"""`make seed`: example reports for the library gallery, plus the public demo account in demo mode.

Re-running it is safe: examples and the demo user are only added when missing.
"""

from sqlalchemy import select

from app import examples
from app.api.auth import DEMO_EMAIL, DEMO_PASSWORD
from app.auth import create_user
from app.config import get_settings
from app.db import session_scope
from app.models import User


def main() -> None:
    settings = get_settings()
    if settings.demo_mode:
        with session_scope() as session:
            if not session.scalar(select(User).where(User.email == DEMO_EMAIL)):
                # One user with both working roles; the two checkpoints stay separate steps.
                create_user(session, DEMO_EMAIL, DEMO_PASSWORD, ["analyst", "reviewer"], "Demo")
                print(f"Created demo user {DEMO_EMAIL}")
    added = examples.load_all()
    print(f"Loaded {added} example report(s).")


if __name__ == "__main__":
    main()
