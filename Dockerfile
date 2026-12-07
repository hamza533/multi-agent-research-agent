# API + worker image (and a `dev` stage used for tests on machines without Python).
# Pinned base images; the runtime runs as a non-root user.
FROM ghcr.io/astral-sh/uv:0.13.13 AS uv

# WeasyPrint needs Pango (text layout) and HarfBuzz; DejaVu gives a serif face for report bodies.
FROM python:3.15.2-slim-bookworm AS base
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && apt-get install -y --no-install-recommends \
       libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

FROM base AS dev
COPY --from=uv /uv /uvx /usr/local/bin/
ENV UV_LINK_MODE=copy
WORKDIR /work

FROM base AS build
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/opt/venv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    UV_HTTP_TIMEOUT=300 uv sync --frozen --no-dev --no-install-project

FROM base AS runtime
RUN useradd --uid 10001 --create-home app
COPY --from=build /opt/venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY alembic.ini ./
COPY migrations ./migrations
COPY app ./app
COPY sample_data ./sample_data
USER app
EXPOSE 8000
# Migrations run on every start (deploy); the app never creates tables itself.
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
