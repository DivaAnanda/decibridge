"""Reading a list of new accounts from an Excel or CSV file.

Pure parsing and validation: nothing is created here. The import view calls
`read_rows` and `check_rows` once to preview and again, on the re-uploaded
file, to commit, so a row that became a duplicate in between is still caught.
"""

from __future__ import annotations

import csv
import io
import zipfile
from itertools import islice
from dataclasses import dataclass, field

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db.models.functions import Lower
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font

from .models import RoleSlug
from .provisioning import NewAccount, normalise_email

User = get_user_model()

MAX_ROWS = 300
MAX_FILE_BYTES = 2 * 1024 * 1024
# An .xlsx is a zip: a tiny upload can unpack to gigabytes and take down the
# only server. Real lists of a few hundred people are far below this.
MAX_UNPACKED_BYTES = 20 * 1024 * 1024
MAX_COLUMNS = 10

# Header text as people type it -> field. Matched case-insensitively.
_HEADER_ALIASES: dict[str, str] = {
    "email": "email",
    "e-mail": "email",
    "nama_lengkap": "full_name",
    "nama lengkap": "full_name",
    "nama": "full_name",
    "full_name": "full_name",
    "role": "roles",
    "peran": "roles",
    "nip": "nip",
    "institusi": "institution",
    "instansi": "institution",
    "institution": "institution",
}
REQUIRED_FIELDS = ("email", "full_name", "roles")

# What a person may write in the role column -> slug.
ROLE_ALIASES: dict[str, str] = {
    "anggota kft": RoleSlug.KFT_MEMBER,
    "ketua kft": RoleSlug.KETUA_KFT,
    "analis hta": RoleSlug.HTA_ANALYST,
    "hta analyst": RoleSlug.HTA_ANALYST,
    "sekretaris kft": RoleSlug.FARMASI_SEKRETARIS,
    "farmasi rs": RoleSlug.FARMASI_SEKRETARIS,
    "admin it": RoleSlug.ADMIN_IT,
    **{slug.value: slug.value for slug in RoleSlug},
}
TEMPLATE_ROLE_NAMES = ("Anggota KFT", "Ketua KFT", "Analis HTA", "Sekretaris KFT", "Admin IT")


class UserImportError(Exception):
    """The file as a whole cannot be read; nothing row-level to report."""


@dataclass
class ImportRow:
    row: int
    email: str
    full_name: str
    roles: list[str]
    nip: str
    institution: str
    errors: list[str] = field(default_factory=list)

    def as_account(self) -> NewAccount:
        return NewAccount(
            email=self.email,
            full_name=self.full_name,
            roles=tuple(self.roles),
            nip=self.nip,
            institution=self.institution,
        )

    def as_dict(self) -> dict:
        return {
            "row": self.row,
            "email": self.email,
            "full_name": self.full_name,
            "roles": self.roles,
            "nip": self.nip,
            "institution": self.institution,
            "errors": self.errors,
        }


def _cell(value) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).strip()


def _table_from_xlsx(data: bytes) -> list[list[str]]:
    unreadable = "File Excel tidak dapat dibaca. Simpan ulang sebagai .xlsx."
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            unpacked = sum(info.file_size for info in archive.infolist())
    except zipfile.BadZipFile as exc:
        raise UserImportError(unreadable) from exc
    if unpacked > MAX_UNPACKED_BYTES:
        raise UserImportError("Isi file Excel terlalu besar. Simpan hanya daftar pengguna.")
    try:
        workbook = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        rows = workbook.worksheets[0].iter_rows(max_col=MAX_COLUMNS, values_only=True)
        # Header + MAX_ROWS + one more, so an overlong file is still detected.
        return [[_cell(v) for v in row] for row in islice(rows, MAX_ROWS + 2)]
    except Exception as exc:  # openpyxl raises several unrelated types
        raise UserImportError(unreadable) from exc


def _table_from_csv(data: bytes) -> list[list[str]]:
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            text = data.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise UserImportError("File CSV tidak dapat dibaca. Simpan sebagai CSV UTF-8.")
    first_line = text.splitlines()[0] if text else ""
    delimiter = ";" if first_line.count(";") > first_line.count(",") else ","
    try:
        rows = csv.reader(io.StringIO(text), delimiter=delimiter)
        return [[c.strip() for c in row[:MAX_COLUMNS]] for row in islice(rows, MAX_ROWS + 2)]
    except csv.Error as exc:
        raise UserImportError("File CSV tidak dapat dibaca. Periksa isinya.") from exc


def read_rows(upload) -> list[tuple[int, dict[str, str]]]:
    """Return (spreadsheet row number, {field: text}) for every non-blank row."""
    if upload is None:
        raise UserImportError("Pilih file Excel (.xlsx) atau CSV terlebih dahulu.")
    if upload.size > MAX_FILE_BYTES:
        raise UserImportError("File terlalu besar (maksimal 2 MB).")

    name = (upload.name or "").lower()
    data = upload.read()
    if name.endswith(".xlsx"):
        table = _table_from_xlsx(data)
    elif name.endswith(".csv"):
        table = _table_from_csv(data)
    else:
        raise UserImportError("Format file harus .xlsx atau .csv.")

    if not table:
        raise UserImportError("File kosong.")

    header = [_HEADER_ALIASES.get(h.strip().lower()) for h in table[0]]
    missing = [f for f in REQUIRED_FIELDS if f not in header]
    if missing:
        raise UserImportError(
            "Kolom wajib tidak ditemukan di baris pertama: email, nama_lengkap, role. "
            "Gunakan template yang disediakan."
        )

    rows: list[tuple[int, dict[str, str]]] = []
    for index, values in enumerate(table[1:], start=2):
        if not any(values):
            continue
        record = {f: "" for f in _HEADER_ALIASES.values()}
        for column, value in zip(header, values):
            if column:
                record[column] = value
        rows.append((index, record))

    if not rows:
        raise UserImportError("Tidak ada baris pengguna di bawah judul kolom.")
    if len(rows) > MAX_ROWS:
        raise UserImportError(f"Terlalu banyak baris ({len(rows)}). Maksimal {MAX_ROWS} per file.")
    return rows


def parse_roles(text: str) -> tuple[list[str], list[str]]:
    """Return (slugs, unrecognised names). Several roles are separated by ';'."""
    slugs: list[str] = []
    unknown: list[str] = []
    for part in text.replace(",", ";").split(";"):
        name = " ".join(part.split()).lower()
        if not name:
            continue
        slug = ROLE_ALIASES.get(name)
        if slug is None:
            unknown.append(part.strip())
        elif slug not in slugs:
            slugs.append(slug)
    return slugs, unknown


def check_rows(rows: list[tuple[int, dict[str, str]]]) -> list[ImportRow]:
    emails = [normalise_email(r["email"]) for _, r in rows if r["email"]]
    taken = set(
        User.objects.annotate(email_lower=Lower("email"))
        .filter(email_lower__in=emails)
        .values_list("email_lower", flat=True)
    )
    first_row_for: dict[str, int] = {}

    checked: list[ImportRow] = []
    for number, record in rows:
        email = normalise_email(record["email"])
        roles, unknown_roles = parse_roles(record["roles"])
        item = ImportRow(
            row=number,
            email=email,
            full_name=record["full_name"].strip(),
            roles=roles,
            nip=record["nip"].strip(),
            institution=record["institution"].strip(),
        )

        if not email:
            item.errors.append("Email wajib diisi.")
        else:
            try:
                validate_email(email)
            except ValidationError:
                item.errors.append("Format email tidak valid.")
            if email in first_row_for:
                item.errors.append(f"Email sama dengan baris {first_row_for[email]}.")
            else:
                first_row_for[email] = number
            if email in taken:
                item.errors.append("Email sudah terdaftar.")

        if not item.full_name:
            item.errors.append("Nama lengkap wajib diisi.")
        elif len(item.full_name) > 180:
            item.errors.append("Nama lengkap terlalu panjang (maksimal 180 karakter).")
        if len(item.nip) > 32:
            item.errors.append("NIP terlalu panjang (maksimal 32 karakter).")
        if len(item.institution) > 180:
            item.errors.append("Institusi terlalu panjang (maksimal 180 karakter).")

        if unknown_roles:
            item.errors.append(
                f"Role tidak dikenal: {', '.join(unknown_roles)}. "
                f"Pilihan: {', '.join(TEMPLATE_ROLE_NAMES)}."
            )
        elif not roles:
            item.errors.append("Role wajib diisi.")

        checked.append(item)
    return checked


def build_template() -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Pengguna"
    sheet.append(["email", "nama_lengkap", "role", "nip", "institusi"])
    for cell in sheet[1]:
        cell.font = Font(bold=True)
    for column, width in zip("ABCDE", (34, 34, 20, 18, 34)):
        sheet.column_dimensions[column].width = width
    # Text format keeps leading zeros in NIP.
    for row in sheet.iter_rows(min_row=2, max_row=MAX_ROWS + 1, min_col=4, max_col=4):
        for cell in row:
            cell.number_format = "@"

    guide = workbook.create_sheet("Petunjuk")
    guide.column_dimensions["A"].width = 100
    lines = [
        "Isi satu pengguna per baris di sheet 'Pengguna', mulai baris 2. Jangan ubah judul kolom.",
        "Kolom wajib: email, nama_lengkap, role. Kolom nip dan institusi boleh kosong.",
        "Role yang dikenali: " + ", ".join(TEMPLATE_ROLE_NAMES) + ".",
        "Satu orang dengan dua role: pisahkan dengan titik koma, misalnya 'Anggota KFT; Ketua KFT'.",
        "Contoh baris: apoteker01@rumahsakit.id | apt. Budi Santoso | Anggota KFT | | RSUP Contoh",
        "Kata sandi awal dibuat oleh sistem dan ditampilkan satu kali setelah impor.",
        "Setiap pengguna wajib mengganti kata sandi saat pertama kali masuk.",
    ]
    for line in lines:
        guide.append([line])

    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
