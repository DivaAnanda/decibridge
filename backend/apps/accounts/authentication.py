"""JWT authentication that holds back accounts which must change their password.

`must_change_password` is set on every new account (its first password was
seen by an administrator) and by Admin IT's forced reset. Until the owner
picks a new password, the token only reaches the endpoints needed to do so.
The frontend sends the user to the change-password page; this is the
server-side guarantee behind it.
"""

from __future__ import annotations

from functools import lru_cache

from django.urls import reverse
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework_simplejwt.authentication import JWTAuthentication

from .tokens import PASSWORD_CLAIM, password_fingerprint

PASSWORD_CHANGE_REQUIRED = "password_change_required"


@lru_cache(maxsize=1)
def _allowed_paths() -> frozenset[str]:
    return frozenset(
        reverse(name)
        for name in ("accounts:me", "accounts:password_change", "accounts:logout")
    )


class PasswordChangeGateAuthentication(JWTAuthentication):
    def authenticate(self, request):
        result = super().authenticate(request)
        if result is None:
            return None
        user, token = result
        # Tokens issued before this deploy carry no fingerprint and simply expire.
        fingerprint = token.get(PASSWORD_CLAIM)
        if fingerprint is not None and fingerprint != password_fingerprint(user):
            raise AuthenticationFailed(
                "Sesi berakhir karena kata sandi telah diganti. Silakan masuk lagi.",
                code="password_changed",
            )
        if user.must_change_password and request.path not in _allowed_paths():
            raise PermissionDenied(
                detail="Anda wajib mengganti kata sandi sebelum melanjutkan.",
                code=PASSWORD_CHANGE_REQUIRED,
            )
        return result
