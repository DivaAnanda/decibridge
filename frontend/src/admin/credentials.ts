import { ROLE_LABEL, type CreatedUser } from './types'

// Semicolons and a BOM: Excel set to Indonesian opens this in columns with
// names intact.
const SEPARATOR = ';'
const BOM = '﻿'

// A leading = + - @ makes Excel run the cell as a formula; names come from an
// uploaded sheet, so neutralise them.
function cell(raw: string): string {
  const value = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  return /[";\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

export function credentialsCsv(users: CreatedUser[]): string {
  const header = ['email', 'nama_lengkap', 'role', 'kata_sandi_awal']
  const lines = users.map((u) =>
    [u.email, u.full_name, u.roles.map((r) => ROLE_LABEL[r]).join(', '), u.temporary_password]
      .map(cell)
      .join(SEPARATOR),
  )
  return BOM + [header.join(SEPARATOR), ...lines].join('\r\n') + '\r\n'
}

export function credentialsText(users: CreatedUser[]): string {
  return users.map((u) => `${u.full_name} | ${u.email} | ${u.temporary_password}`).join('\n')
}

export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
