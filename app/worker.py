"""Job worker. `python -m app.worker` runs it as its own process (WORKER_MODE=separate);
`start_embedded()` runs it in a thread inside the API (WORKER_MODE=embedded, free demo host).

- Long jobs (a graph run takes minutes) keep their lease alive with a heartbeat thread. If the
  process dies, the heartbeat stops, the lease expires after JOB_LEASE_SECONDS and another worker
  reclaims the job; the graph then resumes from its last checkpoint.
- Shutdown is graceful: on SIGTERM the worker stops claiming and lets the current job finish. A job
  it could not finish is released back to the queue.
"""

import importlib
import logging
import os
import signal
import socket
import threading
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from app import jobs
from app.config import get_settings
from app.db import get_sessionmaker
from app.logging_setup import configure_logging, request_id_var

log = logging.getLogger(__name__)

PURGE_EVERY = timedelta(minutes=10)


class PermanentJobError(Exception):
    """Retrying cannot help (bad input, missing configuration)."""


Handler = Callable[[dict[str, Any]], None]

# kind -> "module:function"; imported lazily so the API process doesn't load LangGraph at import.
HANDLERS: dict[str, str] = {
    "run_graph": "app.graph.runner:handle_job",
    "deliver_email": "app.mailer:handle_job",
}


def _handler(kind: str) -> Handler:
    module, func = HANDLERS[kind].split(":")
    fn: Handler = getattr(importlib.import_module(module), func)
    return fn


def _on_dead(kind: str, payload: dict[str, Any], error: str) -> None:
    """Make the final failure visible to people, not only in the jobs table."""
    try:
        if kind == "run_graph":
            from app import events

            events.emit(payload["run_id"], "error", {"reason": error[:300]})
            events.set_status(payload["run_id"], "failed", error=error[:2000])
        elif kind == "deliver_email":
            from app.mailer import mark_failed

            mark_failed(int(payload["delivery_id"]), error)
    except Exception:
        log.exception("could not record dead job", extra={"kind": kind})


class Worker:
    def __init__(self, worker_id: str | None = None) -> None:
        self.worker_id = worker_id or f"{socket.gethostname()}-{os.getpid()}-{uuid.uuid4().hex[:6]}"
        self.stop = threading.Event()
        self._last_purge = datetime.min.replace(tzinfo=UTC)

    def _heartbeat(self, job_id: int, done: threading.Event) -> None:
        interval = get_settings().job_heartbeat_seconds
        while not done.wait(interval):
            try:
                with get_sessionmaker()() as session:
                    if not jobs.heartbeat(session, job_id, self.worker_id):
                        log.warning("lost job lease", extra={"job_id": job_id})
                        return
            except Exception:
                log.exception("heartbeat failed", extra={"job_id": job_id})

    def run_once(self) -> bool:
        """Claim and run one job. Returns False when the queue was empty."""
        maker = get_sessionmaker()
        with maker() as session:
            job = jobs.claim(session, self.worker_id)
            if job is None:
                return False
            job_id, kind, payload = job.id, job.kind, dict(job.payload)
        token = request_id_var.set(f"job-{job_id}")
        done = threading.Event()
        beat = threading.Thread(target=self._heartbeat, args=(job_id, done), daemon=True)
        beat.start()
        try:
            try:
                _handler(kind)(payload)
            except Exception as exc:
                permanent = isinstance(exc, PermanentJobError | KeyError) or bool(
                    getattr(exc, "permanent", False)
                )
                log.warning(
                    "job failed",
                    extra={"job_id": job_id, "kind": kind, "error": type(exc).__name__},
                )
                with maker() as session:
                    error = f"{type(exc).__name__}: {exc}"
                    if jobs.fail(session, job_id, error, permanent):
                        _on_dead(kind, payload, str(exc) or type(exc).__name__)
                return True
            with maker() as session:
                jobs.complete(session, job_id)
        except BaseException:
            # Interrupted mid-job (KeyboardInterrupt/SystemExit): give the job back.
            with maker() as session:
                jobs.release(session, job_id)
            raise
        finally:
            done.set()
            request_id_var.reset(token)
        return True

    def maybe_purge(self) -> None:
        if datetime.now(UTC) - self._last_purge < PURGE_EVERY:
            return
        self._last_purge = datetime.now(UTC)
        try:
            from app import demo

            with get_sessionmaker()() as session:
                demo.purge_expired(session)
        except Exception:
            log.exception("purge failed")

    def run(self) -> None:
        log.info("worker started", extra={"worker_id": self.worker_id})
        poll = get_settings().job_poll_seconds
        while not self.stop.is_set():
            self.maybe_purge()
            try:
                worked = self.run_once()
            except Exception:
                log.exception("worker loop error")
                worked = False
            if not worked:
                self.stop.wait(poll)
        log.info("worker stopped", extra={"worker_id": self.worker_id})


_embedded: tuple[Worker, threading.Thread] | None = None


def start_embedded() -> None:
    global _embedded
    worker = Worker()
    thread = threading.Thread(target=worker.run, name="embedded-worker", daemon=True)
    thread.start()
    _embedded = (worker, thread)


def stop_embedded(timeout: float = 30.0) -> None:
    if _embedded is not None:
        worker, thread = _embedded
        worker.stop.set()
        thread.join(timeout)


def main() -> None:
    configure_logging()
    worker = Worker()

    def _stop(signum: int, _frame: object) -> None:
        log.info("shutdown requested", extra={"signal": signum})
        worker.stop.set()

    signal.signal(signal.SIGTERM, _stop)
    signal.signal(signal.SIGINT, _stop)
    worker.run()


if __name__ == "__main__":
    main()
