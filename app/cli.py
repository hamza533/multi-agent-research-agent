"""Admin commands.

`python -m app.cli create-admin --email you@example.com` prompts for the password (used by
`make create-admin`; credentials never live in .env, CONVENTIONS section 10).
`python -m app.cli create-user --email a@b.c --roles analyst,reviewer` adds another user.
`python -m app.cli purge` runs the retention purge once.
"""

import argparse
import getpass
import os
import sys

from sqlalchemy import select

from app.auth import ROLES, create_user
from app.db import session_scope
from app.models import User


def _create(email: str, password: str, roles: list[str], name: str) -> int:
    with session_scope() as session:
        if session.scalar(select(User).where(User.email == email.lower())):
            print(f"User {email} already exists.")
            return 0
        try:
            create_user(session, email, password, roles, name)
        except ValueError as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 1
    print(f"Created {', '.join(roles)} {email}.")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("create-admin", "create-user"):
        cmd = sub.add_parser(name, help=f"{name.replace('-', ' ')}")
        cmd.add_argument("--email", default=os.environ.get("ADMIN_EMAIL"))
        cmd.add_argument("--password", help="omit to be prompted (recommended)")
        cmd.add_argument("--name", default="")
        cmd.add_argument(
            "--roles" if name == "create-user" else "--role",
            dest="roles",
            default="analyst" if name == "create-user" else "admin",
            help=f"comma-separated, from {', '.join(ROLES)}",
        )
    sub.add_parser("purge", help="delete runs older than RUN_RETENTION_DAYS now")
    args = parser.parse_args(argv)

    if args.command == "purge":
        from app import demo

        with session_scope() as session:
            count = demo.purge_expired(session)
        print(f"Purged {count} run(s).")
        return 0

    email = args.email or input("Email: ").strip()
    password = args.password or getpass.getpass("Password (min 12 characters): ")
    roles = [r.strip() for r in args.roles.split(",") if r.strip()]
    return _create(email, password, roles, args.name)


if __name__ == "__main__":
    raise SystemExit(main())
