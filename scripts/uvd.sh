#!/usr/bin/env sh
# Run any uv command inside Docker, for machines without Python/uv installed.
#   scripts/uvd.sh run pytest -q
# The virtualenv lives in a named volume (Linux wheels never touch the working tree). The image
# is the repo's `dev` stage (Python 3.12 + uv + WeasyPrint's Pango libraries); build it once with
# `docker build --target dev -t research-agent-dev .`. The container joins the compose network so
# DATABASE_URL can point at the `db` service.
set -eu
IMAGE="${UVD_IMAGE:-research-agent-dev}"
NETWORK="${UVD_NETWORK:-multi-agent-research-agent_default}"
docker network inspect "$NETWORK" >/dev/null 2>&1 || NETWORK=bridge
TTY=""; [ -t 0 ] && [ -t 1 ] && TTY="-it"
# MSYS_NO_PATHCONV stops Git Bash on Windows from rewriting /work into a Windows path.
MSYS_NO_PATHCONV=1 exec docker run --rm $TTY \
  --network "$NETWORK" \
  -v "$(pwd)":/work -w /work \
  -v mara-venv:/venv -e UV_PROJECT_ENVIRONMENT=/venv \
  -v "${UVD_CACHE_VOLUME:-uvcache}":/root/.cache/uv -e UV_LINK_MODE=copy \
  -e DATABASE_URL -e TEST_DATABASE_URL -e GEMINI_API_KEY -e LLM_MODEL -e TAVILY_API_KEY \
  -e LANGFUSE_PUBLIC_KEY -e LANGFUSE_SECRET_KEY -e LANGFUSE_HOST -e UV_FROZEN -e CI \
  "$IMAGE" uv "$@"
