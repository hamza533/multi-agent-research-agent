# Standard commands for humans and every AI tool (CONVENTIONS 3a). See AGENTS.md.
#
# Needs `uv`, Node 22 and Docker. No uv/Node on your machine? Add DOCKER=1 to any target
# (e.g. `make check DOCKER=1`): uv and npm then run inside containers (scripts/uvd.sh, noded.sh).

COMPOSE      ?= docker compose
COMPOSE_E2E  := $(COMPOSE) -f docker-compose.yml -f docker-compose.e2e.yml
DB_PORT      ?= 55462
E2E_EMAIL    ?= e2e-admin@example.com
E2E_PASSWORD ?= e2e-Throwaway-Passw0rd!

ifeq ($(DOCKER),1)
UV  := scripts/uvd.sh
NPM := scripts/noded.sh npm
DB_HOST := db:5432
DEV_IMAGE := docker build -q --target dev -t research-agent-dev . >/dev/null &&
else
UV  ?= uv
NPM := npm --prefix ui
DB_HOST := localhost:$(DB_PORT)
DEV_IMAGE :=
endif

TEST_DATABASE_URL ?= postgresql+psycopg://research:research@$(DB_HOST)/research_test
export TEST_DATABASE_URL

.PHONY: help setup dev down db lint typecheck test check eval eval-reviewer seed create-admin \
        migrate e2e bicep format

help:             ## list targets
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) | sed 's/:.*##/\t/'

setup:            ## install Python and UI dependencies (frozen lockfiles)
	$(DEV_IMAGE) $(UV) sync --frozen --all-groups
	$(NPM) ci

dev:              ## start db + api + worker + ui (http://localhost:3030)
	$(COMPOSE) up --build

down:             ## stop everything
	$(COMPOSE) down

db:               ## start only Postgres
	$(COMPOSE) up -d --wait db

lint:             ## ruff, formatting, mypy, eslint, prettier, tsc
	$(UV) run ruff check .
	$(UV) run ruff format --check .
	$(UV) run mypy
	$(NPM) run lint
	$(NPM) run format:check
	$(NPM) run typecheck

typecheck:
	$(UV) run mypy
	$(NPM) run typecheck

format:
	$(UV) run ruff format .
	$(UV) run ruff check --fix .
	$(NPM) run format

test:             ## unit + integration tests against a real Postgres (mocked LLM and Tavily)
	@if [ -z "$$CI" ]; then $(COMPOSE) up -d --wait db; fi
	$(UV) run pytest

check: lint test  ## must pass before every commit

eval:             ## real Gemini + Tavily runs on eval/topics.yaml → eval/results.{md,json} (needs keys)
	$(UV) run python -m eval.run

eval-reviewer:    ## reviewer catch rate on the 10 planted-error drafts only
	$(UV) run python -m eval.run --only reviewer

seed:             ## example reports + demo user (idempotent)
	$(COMPOSE) exec api python -m app.seed

create-admin:     ## create the first admin (prompts for email and password)
	$(COMPOSE) exec api python -m app.cli create-admin

migrate:
	$(UV) run alembic upgrade head

e2e:              ## Playwright: start → approve plan → progress → approve report → PDF (mocks)
	$(COMPOSE_E2E) up -d --build --wait
	$(COMPOSE_E2E) exec -T api python -m app.cli create-admin --email $(E2E_EMAIL) --password '$(E2E_PASSWORD)' --role admin
	cd ui && E2E_BASE_URL=http://localhost:3030 E2E_EMAIL=$(E2E_EMAIL) E2E_PASSWORD='$(E2E_PASSWORD)' npx playwright test

bicep:            ## validate the Azure production profile (needs the Azure CLI)
	az bicep build --file deploy/azure/main.bicep --stdout > /dev/null
	az bicep lint --file deploy/azure/main.bicep
