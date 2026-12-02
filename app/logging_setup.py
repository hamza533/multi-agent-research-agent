"""Structured JSON logs with a request ID on every line. Log IDs and metadata only: never secrets,
page or report text or personal data (CONVENTIONS section 5)."""

import json
import logging
import sys
from contextvars import ContextVar
from datetime import UTC, datetime

from app.config import get_settings

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")

_STANDARD = set(vars(logging.LogRecord("", 0, "", 0, "", (), None))) | {"message", "asctime"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry = {
            "ts": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
            "request_id": request_id_var.get(),
        }
        entry.update({k: v for k, v in vars(record).items() if k not in _STANDARD})
        if record.exc_info:
            entry["exc"] = self.formatException(record.exc_info)
        return json.dumps(entry, default=str)


def configure_logging() -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(get_settings().log_level)
    for noisy in (
        "uvicorn.access",
        "httpx",
        "httpcore",
        "langfuse",
        "opentelemetry",
        "google_genai",
    ):
        logging.getLogger(noisy).setLevel(logging.WARNING)
