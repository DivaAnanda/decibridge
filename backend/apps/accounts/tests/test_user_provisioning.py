"""Admin IT creates accounts, one at a time or from a file (2026-11-26).

Pak Anom asked to add about 30 pharmacists himself for a pilot. New accounts
get a generated first password, shown once, and must change it at first
sign-in; the server enforces that.
"""

from __future__ import annotations

import io

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from openpyxl import Workbook, load_workbook
from rest_framework.test import APIClient

from apps.accounts.models import RoleSlug
from apps.accounts.provisioning import generate_temporary_password
from apps.accounts.user_import import MAX_ROWS
from apps.audit.models import AuditLog

pytestmark = pytest.mark.django_db

User = get_user_model()
HEADER = ["email", "nama_lengkap", "role", "nip", "institusi"]


def _list_url() -> str:
    return reverse("user_admin:user_list")


def _import_url() -> str:
    return reverse("user_admin:user_import")


def _xlsx(rows: list[list[str]], header: list[str] = HEADER) -> SimpleUploadedFile:
    workbook = Workbook()
    sheet = workbook.active
    sheet.append(header)
    for row in rows:
        sheet.append(row)
    buffer = io.BytesIO()
    workbook.save(buffer)
    return SimpleUploadedFile(
        "pengguna.xlsx",
        buffer.getvalue(),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


def _csv(text: str) -> SimpleUploadedFile:
    return SimpleUploadedFile("pengguna.csv", text.encode("utf-8-sig"), content_type="text/csv")


def _login(email: str, password: str) -> APIClient:
    client = APIClient()
    response = client.post(
        "/api/v1/auth/login/", {"email": email, "password": password}, format="json"
    )
    assert response.status_code == 200, response.data
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
    return client


def _new_member(admin_it_client, email="apoteker01@rs.id") -> dict:
    response = admin_it_client.post(
        _list_url(),
        {"email": email, "full_name": "apt. Budi", "roles": [RoleSlug.KFT_MEMBER]},
        format="json",
    )
    assert response.status_code == 201, response.data
    return response.data


class TestTemporaryPassword:
    def test_passes_the_project_password_rules(self):
        for _ in range(50):
            validate_password(generate_temporary_password())

    def test_is_different_each_time(self):
        assert len({generate_temporary_password() for _ in range(50)}) == 50


class TestCreateOne:
    def test_creates_an_active_account_that_must_change_its_password(self, admin_it_client):
        data = _new_member(admin_it_client, email="  Apoteker01@RS.id ")

        user = User.objects.get(pk=data["id"])
        assert user.email == "apoteker01@rs.id"
        assert user.is_active
        assert user.must_change_password
        assert user.role_slugs == [RoleSlug.KFT_MEMBER]
        assert user.check_password(data["temporary_password"])

    def test_is_audited_without_the_password(self, admin_it_client):
        data = _new_member(admin_it_client)

        entries = AuditLog.objects.filter(target_object_id=str(data["id"]))
        admin_entry = entries.get(metadata__module="user_administration")
        assert admin_entry.action == AuditLog.Action.CREATE
        assert admin_entry.metadata["target_email"] == "apoteker01@rs.id"
        assert admin_entry.metadata["source"] == "manual"
        for entry in entries:
            assert data["temporary_password"] not in str(entry.diff) + str(entry.metadata)

    def test_password_is_never_returned_again(self, admin_it_client):
        data = _new_member(admin_it_client)

        listing = admin_it_client.get(_list_url()).data
        row = next(r for r in listing if r["id"] == data["id"])
        assert "temporary_password" not in row
        assert "password" not in row

    def test_refuses_an_email_already_registered_in_any_case(self, admin_it_client, hta_user):
        response = admin_it_client.post(
            _list_url(),
            {"email": hta_user.email.upper(), "full_name": "X", "roles": [RoleSlug.KFT_MEMBER]},
            format="json",
        )
        assert response.status_code == 400
        assert "email" in response.data

    def test_needs_at_least_one_role(self, admin_it_client):
        response = admin_it_client.post(
            _list_url(), {"email": "a@rs.id", "full_name": "A", "roles": []}, format="json"
        )
        assert response.status_code == 400
        assert "roles" in response.data

    @pytest.mark.parametrize(
        "client_fixture", ["hta_client", "ketua_client", "kft_member_client"]
    )
    def test_only_admin_it_may_create(self, request, client_fixture):
        client = request.getfixturevalue(client_fixture)
        response = client.post(
            _list_url(),
            {"email": "a@rs.id", "full_name": "A", "roles": [RoleSlug.KFT_MEMBER]},
            format="json",
        )
        assert response.status_code == 403
        assert not User.objects.filter(email="a@rs.id").exists()


class TestPasswordChangeGate:
    def test_new_account_is_held_until_it_changes_its_password(self, admin_it_client):
        data = _new_member(admin_it_client)
        client = _login("apoteker01@rs.id", data["temporary_password"])

        blocked = client.get("/api/v1/cases/")
        assert blocked.status_code == 403
        assert blocked.data["detail"].code == "password_change_required"

        me = client.get("/api/v1/auth/me/")
        assert me.status_code == 200
        assert me.data["must_change_password"] is True

        changed = client.post(
            "/api/v1/auth/password/change/",
            {"current_password": data["temporary_password"], "new_password": "Formularium#2026"},
            format="json",
        )
        assert changed.status_code == 200
        assert client.get("/api/v1/auth/me/").status_code == 401

        client.credentials(HTTP_AUTHORIZATION=f"Bearer {changed.data['access']}")
        assert client.get("/api/v1/cases/").status_code == 200
        assert client.get("/api/v1/auth/me/").data["must_change_password"] is False

    def test_forced_reset_holds_an_existing_account(self, admin_it_client, hta_user):
        client = _login(hta_user.email, "TestPass123!")
        assert client.get("/api/v1/cases/").status_code == 200

        admin_it_client.post(
            reverse("user_admin:user_force_password_reset", args=[hta_user.id])
        )
        assert client.get("/api/v1/cases/").status_code == 403

    def test_wrong_current_password_is_refused_in_indonesian(self, admin_it_client):
        data = _new_member(admin_it_client)
        client = _login("apoteker01@rs.id", data["temporary_password"])

        response = client.post(
            "/api/v1/auth/password/change/",
            {"current_password": "salah", "new_password": "Formularium#2026"},
            format="json",
        )
        assert response.status_code == 400
        assert response.data["current_password"] == ["Kata sandi saat ini salah."]


class TestTemporaryPasswordReissue:
    def _url(self, user_id: int) -> str:
        return reverse("user_admin:user_temporary_password", args=[user_id])

    def test_gives_a_locked_out_user_a_new_first_password(self, admin_it_client, hta_user):
        response = admin_it_client.post(self._url(hta_user.id))

        assert response.status_code == 200
        hta_user.refresh_from_db()
        assert hta_user.must_change_password
        assert hta_user.check_password(response.data["temporary_password"])
        assert not hta_user.check_password("TestPass123!")
        entry = AuditLog.objects.get(metadata__reason="temporary_password_issued")
        assert response.data["temporary_password"] not in str(entry.diff) + str(entry.metadata)

    def test_refuses_the_administrators_own_account(self, admin_it_client, admin_it_user):
        response = admin_it_client.post(self._url(admin_it_user.id))
        assert response.status_code == 400

    def test_only_admin_it_may_issue(self, ketua_client, hta_user):
        assert ketua_client.post(self._url(hta_user.id)).status_code == 403


class TestImportPreview:
    def test_reports_every_row_and_creates_nothing(self, admin_it_client, hta_user):
        upload = _xlsx(
            [
                ["apoteker01@rs.id", "apt. Ani", "Anggota KFT", "", "RS A"],
                ["apoteker02@rs.id", "apt. Budi", "anggota kft; Ketua KFT", "1987", ""],
                ["apoteker01@rs.id", "apt. Ani lagi", "Anggota KFT", "", ""],
                [hta_user.email, "Sudah ada", "Anggota KFT", "", ""],
                ["bukan-email", "", "Apoteker", "", ""],
            ]
        )
        response = admin_it_client.post(_import_url(), {"file": upload}, format="multipart")

        assert response.status_code == 200
        rows = {r["row"]: r for r in response.data["rows"]}
        assert rows[2]["errors"] == []
        assert rows[3]["roles"] == [RoleSlug.KFT_MEMBER, RoleSlug.KETUA_KFT]
        assert rows[3]["nip"] == "1987"
        assert rows[4]["errors"] == ["Email sama dengan baris 2."]
        assert rows[5]["errors"] == ["Email sudah terdaftar."]
        assert "Format email tidak valid." in rows[6]["errors"]
        assert "Nama lengkap wajib diisi." in rows[6]["errors"]
        assert any(e.startswith("Role tidak dikenal: Apoteker") for e in rows[6]["errors"])
        assert response.data["valid_count"] == 2
        assert response.data["error_count"] == 3
        assert not User.objects.filter(email__startswith="apoteker").exists()

    def test_reads_a_semicolon_csv_with_indonesian_headers(self, admin_it_client):
        upload = _csv("email;nama lengkap;peran\napoteker01@rs.id;apt. Ani;kft_member\n")
        response = admin_it_client.post(_import_url(), {"file": upload}, format="multipart")

        assert response.status_code == 200
        assert response.data["rows"][0]["roles"] == [RoleSlug.KFT_MEMBER]
        assert response.data["error_count"] == 0

    @pytest.mark.parametrize(
        ("upload", "message"),
        [
            (None, "Pilih file"),
            (SimpleUploadedFile("x.txt", b"a"), "Format file"),
            (_xlsx([["a@rs.id", "A"]], header=["email", "nama_lengkap"]), "Kolom wajib"),
            (_xlsx([]), "Tidak ada baris"),
        ],
    )
    def test_explains_a_file_it_cannot_use(self, admin_it_client, upload, message):
        payload = {"file": upload} if upload else {}
        response = admin_it_client.post(_import_url(), payload, format="multipart")

        assert response.status_code == 400
        assert message in response.data["detail"]

    def test_caps_the_number_of_rows(self, admin_it_client):
        rows = [[f"u{i}@rs.id", f"U {i}", "Anggota KFT", "", ""] for i in range(MAX_ROWS + 1)]
        response = admin_it_client.post(_import_url(), {"file": _xlsx(rows)}, format="multipart")

        assert response.status_code == 400
        assert "Terlalu banyak baris" in response.data["detail"]

    def test_only_admin_it_may_import(self, hta_client):
        upload = _xlsx([["a@rs.id", "A", "Anggota KFT", "", ""]])
        response = hta_client.post(_import_url(), {"file": upload}, format="multipart")
        assert response.status_code == 403


class TestImportCommit:
    def test_creates_every_account_with_its_own_first_password(self, admin_it_client):
        upload = _xlsx(
            [[f"apoteker{i:02d}@rs.id", f"apt. {i}", "Anggota KFT", "", "RS A"] for i in range(30)]
        )
        response = admin_it_client.post(
            _import_url(), {"file": upload, "commit": "true"}, format="multipart"
        )

        assert response.status_code == 201
        created = response.data["created"]
        assert len(created) == 30
        assert len({c["temporary_password"] for c in created}) == 30
        users = User.objects.filter(email__startswith="apoteker")
        assert users.count() == 30
        assert all(u.must_change_password and u.institution == "RS A" for u in users)
        assert AuditLog.objects.filter(
            action=AuditLog.Action.CREATE, metadata__source="import"
        ).count() == 30

    def test_creates_nothing_when_any_row_is_wrong(self, admin_it_client):
        upload = _xlsx(
            [
                ["apoteker01@rs.id", "apt. Ani", "Anggota KFT", "", ""],
                ["apoteker02@rs.id", "", "Anggota KFT", "", ""],
            ]
        )
        response = admin_it_client.post(
            _import_url(), {"file": upload, "commit": "true"}, format="multipart"
        )

        assert response.status_code == 400
        assert response.data["error_count"] == 1
        assert not User.objects.filter(email__startswith="apoteker").exists()


class TestTemplate:
    def test_downloads_a_blank_sheet_with_the_expected_columns(self, admin_it_client):
        response = admin_it_client.get(reverse("user_admin:user_import_template"))

        assert response.status_code == 200
        assert "template_pengguna_decibridge.xlsx" in response["Content-Disposition"]
        workbook = load_workbook(io.BytesIO(response.content))
        rows = list(workbook["Pengguna"].iter_rows(values_only=True))
        assert list(rows[0]) == HEADER
        assert [r for r in rows[1:] if any(r)] == []

    def test_only_admin_it_may_download(self, kft_member_client):
        response = kft_member_client.get(reverse("user_admin:user_import_template"))
        assert response.status_code == 403
