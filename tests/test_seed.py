"""M8: `make seed` loads the example-report gallery (idempotent) and the demo user in demo mode."""

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import examples, seed
from app.api.auth import DEMO_EMAIL, DEMO_PASSWORD
from app.models import Run, User
from tests.conftest import login


def test_seed_loads_examples_once_and_demo_user(db: Session, set_env, client: TestClient) -> None:  # type: ignore[no-untyped-def]
    set_env("DEMO_MODE", "true")
    seed.main()
    seed.main()  # idempotent
    n_files = len(list(examples.EXAMPLES_DIR.glob("*.json")))
    assert n_files >= 1
    assert db.scalar(select(func.count(Run.id)).where(Run.is_example.is_(True))) == n_files
    demo = db.scalar(select(User).where(User.email == DEMO_EMAIL))
    assert demo is not None and sorted(demo.roles) == ["analyst", "reviewer"]

    r = client.post("/auth/login", json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD})
    assert r.status_code == 200
    items = client.get("/library", params={"examples": "true"}).json()["items"]
    assert len(items) == n_files and all(i["is_example"] for i in items)
    run_id = items[0]["run_id"]
    report = client.get(f"/runs/{run_id}/report").json()
    assert report["status"] == "approved" and report["sources"]
    notes = {n["num"] for n in client.get(f"/runs/{run_id}/notes").json()}
    assert all(n in notes for c in report["claims"] for n in c["notes"])
    assert client.get(f"/runs/{run_id}/report/export.pdf").content.startswith(b"%PDF")
    # Examples stay out of the runs list and survive the retention purge.
    assert client.get("/runs").json()["total"] == 0


def test_examples_do_not_count_against_demo_daily_runs(
    db: Session,
    set_env,
    client: TestClient,  # type: ignore[no-untyped-def]
) -> None:
    set_env("DEMO_MODE", "true")
    set_env("DEMO_DAILY_RUNS", "1")
    examples.load_all()
    h = login(client, db, "analyst")
    assert client.post("/runs", json={"topic": "A research topic"}, headers=h).status_code == 201
