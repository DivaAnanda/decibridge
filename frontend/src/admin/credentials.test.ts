import { describe, expect, it } from 'vitest'

import { credentialsCsv, credentialsText } from './credentials'
import type { CreatedUser } from './types'

function created(overrides: Partial<CreatedUser>): CreatedUser {
  return {
    id: 1,
    email: 'apoteker01@rs.id',
    full_name: 'apt. Ani',
    nip: '',
    institution: '',
    roles: ['kft_member'],
    is_active: true,
    must_change_password: true,
    date_joined: '',
    last_login: null,
    last_login_ip: null,
    temporary_password: 'Ab3dEf7hJk9m',
    ...overrides,
  }
}

describe('first-password list', () => {
  it('writes an Excel-friendly CSV with a BOM, semicolons and role names', () => {
    const csv = credentialsCsv([
      created({}),
      created({ id: 2, email: 'b@rs.id', full_name: 'apt. Budi; S.Farm', roles: ['kft_member', 'ketua_kft'] }),
    ])

    expect(csv.startsWith('﻿')).toBe(true)
    const lines = csv.slice(1).trim().split('\r\n')
    expect(lines[0]).toBe('email;nama_lengkap;role;kata_sandi_awal')
    expect(lines[1]).toBe('apoteker01@rs.id;apt. Ani;Anggota KFT;Ab3dEf7hJk9m')
    expect(lines[2]).toBe('b@rs.id;"apt. Budi; S.Farm";Anggota KFT, Ketua KFT;Ab3dEf7hJk9m')
  })

  it('neutralises cells Excel would run as formulas', () => {
    const csv = credentialsCsv([created({ full_name: '=HYPERLINK("http://x")' })])
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`)
  })

  it('writes one readable line per account for copying', () => {
    expect(credentialsText([created({})])).toBe('apt. Ani | apoteker01@rs.id | Ab3dEf7hJk9m')
  })
})
