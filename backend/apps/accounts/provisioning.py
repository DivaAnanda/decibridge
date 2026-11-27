"""Creating accounts from the Admin IT screen (2026-11-26).

Pak Anom needs to add about 30 pharmacists for a pilot without database
access, so Admin IT can now create accounts one at a time or from a file.

A new account needs a first password, which the administrator has to hand
over. The system generates it, shows it once in the create response, and
flags the account so the owner must replace it at first sign-in. It is never
stored in clear text, never shown again, and never written to the audit log.
"""

from __future__ import annotations

import secrets
from dataclasses import dataclass

from django.contrib.auth import get_user_model
from django.db import transaction

from .models import Role
from .tokens import revoke_refresh_tokens

User = get_user_model()

# No 0/O, 1/l/I: the password is read off a screen or a printed list.
_ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
TEMPORARY_PASSWORD_LENGTH = 12


def generate_temporary_password() -> str:
    while True:
        password = "".join(secrets.choice(_ALPHABET) for _ in range(TEMPORARY_PASSWORD_LENGTH))
        has_digit = any(c.isdigit() for c in password)
        has_letter = any(c.isalpha() for c in password)
        if has_digit and has_letter:
            return password


def normalise_email(email: str) -> str:
    return email.strip().lower()


@dataclass(frozen=True)
class NewAccount:
    email: str
    full_name: str
    roles: tuple[str, ...]
    nip: str = ""
    institution: str = ""


def create_account(account: NewAccount) -> tuple[User, str]:
    """Create one active account that must change its password at first sign-in."""
    password = generate_temporary_password()
    with transaction.atomic():
        user = User.objects.create_user(
            email=normalise_email(account.email),
            password=password,
            full_name=account.full_name.strip(),
            nip=account.nip.strip(),
            institution=account.institution.strip(),
            must_change_password=True,
        )
        user.groups.set([r.group for r in Role.objects.filter(slug__in=account.roles)])
    return user, password


def issue_temporary_password(user: User) -> str:
    """Replace a forgotten or lost password with a new first password."""
    password = generate_temporary_password()
    user.set_password(password)
    user.must_change_password = True
    user.save(update_fields=["password", "must_change_password"])
    revoke_refresh_tokens(user)
    return password
