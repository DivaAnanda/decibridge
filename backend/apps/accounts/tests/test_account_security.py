"""Security review of account provisioning (2026-11-26).

A first password is seen by an administrator, so changing or resetting a
password must end every older session; Admin IT must not take over staff
accounts; uploads must not exhaust the single server.
"""

from __future__ import annotations

import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from openpyxl import Workbook
from rest_framework.test import APIClient

from apps.accounts import user_import

pytestmark = pytest.mark.django_db

NEW_PASSWORD = "Formularium#2026"


def _login(email: str, password: str) -> tuple[APIClient, dict]:
    client = APIClient()
    response = client.post(
        "/api/v1/auth/login/", {"email": email, "password": password}, format="json"
    )
    assert response.status_code == 200, response.data
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
    return client, response.data


def _change(client: APIClient, current: str, new: str):
    return client.post(
        "/api/v1/auth/password/change/",
        {"current_password": current, "new_password": new},
        format="json",
    )


class TestSessionsEndOnPasswordChange:
    def test_older_sessions_stop_working_and_this_one_continues(self, hta_user):
        other_session, other_tokens = _login(hta_user.email, "TestPass123!")
        this_session, _ = _login(hta_user.email, "TestPass123!")

        response = _change(this_session, "TestPass123!", NEW_PASSWORD)
        assert response.status_code == 200

        assert other_session.get("/api/v1/auth/me/").status_code == 401
        refreshed = APIClient().post(
            "/api/v1/auth/refresh/", {"refresh": other_tokens["refresh"]}, format="json"
        )
        assert refreshed.status_code == 401

        fresh = APIClient()
        fresh.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
        assert fresh.get("/api/v1/auth/me/").status_code == 200

    def test_reissued_first_password_ends_the_users_sessions(self, admin_it_client, hta_user):
        session, _ = _login(hta_user.email, "TestPass123!")

        admin_it_client.post(reverse("user_admin:user_temporary_password", args=[hta_user.id]))

        assert session.get("/api/v1/auth/me/").status_code == 401

    def test_new_password_must_differ_from_the_current_one(self, hta_user):
        session, _ = _login(hta_user.email, "TestPass123!")

        response = _change(session, "TestPass123!", "TestPass123!")

        assert response.status_code == 400
        assert "new_password" in response.data


class TestTemporaryPasswordLimits:
    def test_refuses_staff_and_superuser_accounts(self, admin_it_client, user_factory):
        staff = user_factory(email="staff@rs.id", is_staff=True)
        url = reverse("user_admin:user_temporary_password", args=[staff.id])

        response = admin_it_client.post(url)

        assert response.status_code == 403
        staff.refresh_from_db()
        assert staff.check_password("TestPass123!")

    def test_first_password_responses_are_not_cached(self, admin_it_client):
        response = admin_it_client.post(
            reverse("user_admin:user_list"),
            {"email": "a@rs.id", "full_name": "A", "roles": ["kft_member"]},
            format="json",
        )
        assert "no-store" in response["Cache-Control"]


class TestLoginIgnoresEmailCase:
    def test_signs_in_with_capitals(self, hta_user):
        response = APIClient().post(
            "/api/v1/auth/login/",
            {"email": hta_user.email.upper(), "password": "TestPass123!"},
            format="json",
        )
        assert response.status_code == 200


class TestUploadLimits:
    def _xlsx(self) -> SimpleUploadedFile:
        workbook = Workbook()
        sheet = workbook.active
        sheet.append(["email", "nama_lengkap", "role"])
        sheet.append(["a@rs.id", "A", "Anggota KFT"])
        buffer = io.BytesIO()
        workbook.save(buffer)
        return SimpleUploadedFile("pengguna.xlsx", buffer.getvalue())

    def test_refuses_a_workbook_that_unpacks_too_large(self, admin_it_client, monkeypatch):
        monkeypatch.setattr(user_import, "MAX_UNPACKED_BYTES", 100)

        response = admin_it_client.post(
            reverse("user_admin:user_import"), {"file": self._xlsx()}, format="multipart"
        )

        assert response.status_code == 400
        assert "terlalu besar" in response.data["detail"]

    def test_refuses_a_file_that_is_not_a_workbook(self, admin_it_client):
        upload = SimpleUploadedFile("pengguna.xlsx", b"bukan excel")
        response = admin_it_client.post(
            reverse("user_admin:user_import"), {"file": upload}, format="multipart"
        )
        assert response.status_code == 400

    def test_explains_an_unreadable_csv(self, admin_it_client):
        huge_field = '"' + "x" * 200_000 + '"'
        upload = SimpleUploadedFile(
            "pengguna.csv", f"email,nama_lengkap,role\n{huge_field},A,kft_member\n".encode()
        )
        response = admin_it_client.post(
            reverse("user_admin:user_import"), {"file": upload}, format="multipart"
        )
        assert response.status_code == 400
        assert "CSV" in response.data["detail"]
