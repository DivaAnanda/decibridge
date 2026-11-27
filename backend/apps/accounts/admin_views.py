"""Admin IT user administration (Round 3, L4).

Acceptance testing found no way for Admin IT to do the job the brief assigns it:

    "Saya tidak menemukan menu untuk: melihat daftar pengguna; mengaktifkan/
     menonaktifkan akun; mengubah atau menetapkan role; memaksa reset kata sandi;
     melihat riwayat login; memantau kegagalan login."

Login events were already captured by `accounts.signals` into the append-only
AuditLog, so the history endpoints read existing data rather than adding a new
store.

Every mutation is audited, and an administrator cannot disable or demote their
own account -- locking the last administrator out is unrecoverable without
database access.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils.cache import add_never_cache_headers
from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.middleware import client_ip
from apps.audit.models import AuditLog
from apps.versioning.serializers import AuditLogEntrySerializer

from .admin_serializers import (
    AdminUserCreateSerializer,
    AdminUserSerializer,
    AdminUserUpdateSerializer,
)
from .models import Role
from .permissions import IsAdminIT
from .provisioning import NewAccount, create_account, issue_temporary_password
from .user_import import UserImportError, build_template, check_rows, read_rows

User = get_user_model()

LOGIN_ACTIONS = (
    AuditLog.Action.LOGIN_SUCCESS,
    AuditLog.Action.LOGIN_FAILED,
    AuditLog.Action.LOGOUT,
)
HISTORY_PAGE_SIZE = 100


def _audit(request: Request, *, action, target, diff=None, metadata=None) -> None:
    AuditLog.record(
        action=action,
        actor=request.user,
        target=target,
        diff=diff,
        metadata=metadata,
        ip=client_ip(request),
        user_agent=request.META.get("HTTP_USER_AGENT", "")[:512],
    )


def _audit_created(request: Request, user, *, source: str) -> None:
    _audit(
        request,
        action=AuditLog.Action.CREATE,
        target=user,
        diff={"after": {"roles": sorted(user.role_slugs), "is_active": user.is_active}},
        metadata={
            "module": "user_administration",
            "target_email": user.email,
            "source": source,
        },
    )


def _created_payload(request: Request, user, password: str) -> dict:
    # The only place a first password ever leaves the server.
    data = AdminUserSerializer(user, context={"request": request}).data
    return {**data, "temporary_password": password}


def _no_store(response: Response) -> Response:
    add_never_cache_headers(response)
    return response


def _email_taken() -> Response:
    return Response(
        {"detail": "Email baru saja didaftarkan oleh proses lain. Periksa ulang daftar pengguna."},
        status=status.HTTP_409_CONFLICT,
    )


class UserAdminListView(APIView):
    """GET /api/v1/admin/users/ - every account, newest first.

    POST creates one account with a generated first password, returned once.
    """

    permission_classes = (IsAuthenticated, IsAdminIT)

    def get(self, request: Request) -> Response:
        users = User.objects.all().prefetch_related("groups__role").order_by("-date_joined")

        search = request.query_params.get("search", "").strip()
        if search:
            users = users.filter(
                Q(email__icontains=search) | Q(full_name__icontains=search)
            )

        active = request.query_params.get("is_active")
        if active in {"true", "false"}:
            users = users.filter(is_active=active == "true")

        return Response(
            AdminUserSerializer(users, many=True, context={"request": request}).data
        )

    def post(self, request: Request) -> Response:
        serializer = AdminUserCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            user, password = create_account(
                NewAccount(
                    email=data["email"],
                    full_name=data["full_name"],
                    roles=tuple(data["roles"]),
                    nip=data["nip"],
                    institution=data["institution"],
                )
            )
        except IntegrityError:
            return _email_taken()
        _audit_created(request, user, source="manual")
        return _no_store(
            Response(_created_payload(request, user, password), status=status.HTTP_201_CREATED)
        )


class UserImportView(APIView):
    """POST /api/v1/admin/users/import/ - accounts from an .xlsx or .csv file.

    Without `commit` it only checks the file and returns every row with its
    problems. With `commit=true` the same file is checked again and, only if
    every row is valid, all accounts are created together.
    """

    permission_classes = (IsAuthenticated, IsAdminIT)
    parser_classes = (MultiPartParser, FormParser)

    def post(self, request: Request) -> Response:
        commit = str(request.data.get("commit", "")).lower() in {"true", "1"}
        try:
            rows = check_rows(read_rows(request.FILES.get("file")))
        except UserImportError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        error_count = sum(1 for r in rows if r.errors)
        summary = {
            "rows": [r.as_dict() for r in rows],
            "valid_count": len(rows) - error_count,
            "error_count": error_count,
        }
        if not commit:
            return Response(summary)
        if error_count:
            return Response(
                {**summary, "detail": "Perbaiki baris yang bermasalah, lalu unggah ulang."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        created = []
        try:
            with transaction.atomic():
                for row in rows:
                    user, password = create_account(row.as_account())
                    _audit_created(request, user, source="import")
                    created.append(_created_payload(request, user, password))
        except IntegrityError:
            return _email_taken()
        return _no_store(Response({"created": created}, status=status.HTTP_201_CREATED))


class UserImportTemplateView(APIView):
    """GET /api/v1/admin/users/import/template/ - the blank .xlsx to fill in."""

    permission_classes = (IsAuthenticated, IsAdminIT)

    def get(self, request: Request) -> HttpResponse:
        response = HttpResponse(
            build_template(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        response["Content-Disposition"] = 'attachment; filename="template_pengguna_decibridge.xlsx"'
        return response


class UserAdminDetailView(APIView):
    """GET / PATCH /api/v1/admin/users/{id}/ - account status and roles."""

    permission_classes = (IsAuthenticated, IsAdminIT)

    def get(self, request: Request, user_id: int) -> Response:
        user = get_object_or_404(User, pk=user_id)
        return Response(AdminUserSerializer(user, context={"request": request}).data)

    def patch(self, request: Request, user_id: int) -> Response:
        target = get_object_or_404(User, pk=user_id)
        serializer = AdminUserUpdateSerializer(
            data=request.data, context={"target": target, "actor": request.user}
        )
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        before = {"is_active": target.is_active, "roles": sorted(target.role_slugs)}

        if "is_active" in data:
            target.is_active = data["is_active"]
            target.save(update_fields=["is_active"])

        if "roles" in data:
            groups = [r.group for r in Role.objects.filter(slug__in=data["roles"])]
            target.groups.set(groups)

        target.refresh_from_db()
        after = {"is_active": target.is_active, "roles": sorted(target.role_slugs)}

        if before != after:
            _audit(
                request,
                action=AuditLog.Action.UPDATE,
                target=target,
                diff={"before": before, "after": after},
                metadata={"module": "user_administration", "target_email": target.email},
            )

        return Response(AdminUserSerializer(target, context={"request": request}).data)


class UserForcePasswordResetView(APIView):
    """POST /api/v1/admin/users/{id}/force-password-reset/

    Flags the account so the next sign-in must set a new password. The
    administrator never chooses, sees, or transmits the password itself.
    """

    permission_classes = (IsAuthenticated, IsAdminIT)

    def post(self, request: Request, user_id: int) -> Response:
        target = get_object_or_404(User, pk=user_id)

        if target.must_change_password:
            return Response(
                {"detail": "Akun ini sudah ditandai wajib ganti kata sandi."},
                status=status.HTTP_409_CONFLICT,
            )

        target.must_change_password = True
        target.save(update_fields=["must_change_password"])

        _audit(
            request,
            action=AuditLog.Action.UPDATE,
            target=target,
            diff={"before": {"must_change_password": False},
                  "after": {"must_change_password": True}},
            metadata={"module": "user_administration", "target_email": target.email,
                      "reason": "forced_password_reset"},
        )

        return Response(AdminUserSerializer(target, context={"request": request}).data)


class UserTemporaryPasswordView(APIView):
    """POST /api/v1/admin/users/{id}/temporary-password/

    For a user who forgot their password or never received the first one: a
    new first password, shown once, which must be replaced at next sign-in.
    Not for the administrator's own account (use the change-password page).
    """

    permission_classes = (IsAuthenticated, IsAdminIT)

    def post(self, request: Request, user_id: int) -> Response:
        target = get_object_or_404(User, pk=user_id)
        if target.pk == request.user.pk:
            return Response(
                {"detail": "Untuk akun Anda sendiri, gunakan menu Ganti kata sandi."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        # Staff and superusers reach Django admin; Admin IT must not take them over.
        if target.is_staff or target.is_superuser:
            return Response(
                {"detail": "Kata sandi akun staf sistem tidak dapat diatur dari layar ini."},
                status=status.HTTP_403_FORBIDDEN,
            )
        password = issue_temporary_password(target)
        _audit(
            request,
            action=AuditLog.Action.UPDATE,
            target=target,
            diff={"after": {"must_change_password": True}},
            metadata={
                "module": "user_administration",
                "target_email": target.email,
                "reason": "temporary_password_issued",
            },
        )
        return _no_store(Response(_created_payload(request, target, password)))


class LoginHistoryView(APIView):
    """GET /api/v1/admin/login-history/ - sign-in activity from the audit log.

    `?only_failed=true` narrows to failed attempts for monitoring; `?user_id=`
    scopes to one account.
    """

    permission_classes = (IsAuthenticated, IsAdminIT)

    def get(self, request: Request) -> Response:
        entries = AuditLog.objects.filter(action__in=LOGIN_ACTIONS).select_related("actor")

        if request.query_params.get("only_failed") == "true":
            entries = entries.filter(action=AuditLog.Action.LOGIN_FAILED)

        user_id = request.query_params.get("user_id")
        if user_id:
            entries = entries.filter(actor_id=user_id)

        entries = entries.order_by("-created_at")[:HISTORY_PAGE_SIZE]
        return Response(
            AuditLogEntrySerializer(entries, many=True, context={"request": request}).data
        )
