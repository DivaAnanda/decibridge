"""Sessions end when a password changes.

Every token carries a short fingerprint of the password hash. When the
password changes (first-password change, reset, forgotten password), older
tokens no longer match and are refused at once, and outstanding refresh
tokens are blacklisted so they cannot mint new ones. This matters because a
first password is seen by an administrator and may sit in a downloaded list.
"""

from __future__ import annotations

import hashlib

from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

PASSWORD_CLAIM = "pwd"


def password_fingerprint(user) -> str:
    return hashlib.sha256(user.password.encode()).hexdigest()[:16]


def refresh_token_for(user) -> RefreshToken:
    token = RefreshToken.for_user(user)
    token[PASSWORD_CLAIM] = password_fingerprint(user)
    return token


def issue_tokens(user) -> dict[str, str]:
    refresh = refresh_token_for(user)
    return {"refresh": str(refresh), "access": str(refresh.access_token)}


def revoke_refresh_tokens(user) -> None:
    for token in OutstandingToken.objects.filter(user=user, blacklistedtoken__isnull=True):
        BlacklistedToken.objects.get_or_create(token=token)
