from fastapi import FastAPI

app = FastAPI(title="Scout Research API", version="0.1.0")


@app.get("/health", tags=["health"])
def health() -> dict[str, str]:
    """Liveness: the process is up."""
    return {"status": "ok"}


@app.get("/ready", tags=["health"])
def ready() -> dict[str, str]:
    return {"status": "ok"}
