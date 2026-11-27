import { useState } from 'react'
import { Alert, Button, Group, Modal, ScrollArea, Stack, Table, Text } from '@mantine/core'
import { IconCopy, IconDownload } from '@tabler/icons-react'

import { useUnsavedChanges } from '../components/unsaved/useUnsavedChanges'
import { credentialsCsv, credentialsText, saveFile } from './credentials'
import { ROLE_LABEL, type CreatedUser } from './types'

interface Props {
  users: CreatedUser[] | null
  onClose: () => void
}

/** First passwords leave the server once; this is the only place they appear. */
export function CredentialsModal({ users, onClose }: Props): JSX.Element {
  const [kept, setKept] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const opened = users !== null && users.length > 0

  useUnsavedChanges(opened && !kept, 'Daftar kata sandi awal belum diunduh atau disalin')

  const close = (): void => {
    setKept(false)
    setConfirmClose(false)
    onClose()
  }

  const download = (): void => {
    if (!users) return
    const stamp = new Date().toISOString().slice(0, 10)
    saveFile(
      new Blob([credentialsCsv(users)], { type: 'text/csv;charset=utf-8' }),
      `akun_baru_decibridge_${stamp}.csv`,
    )
    setKept(true)
  }

  const copy = async (): Promise<void> => {
    if (!users) return
    await navigator.clipboard.writeText(credentialsText(users))
    setKept(true)
  }

  return (
    <Modal
      opened={opened}
      onClose={() => (kept ? close() : setConfirmClose(true))}
      closeOnClickOutside={false}
      title={<Text fw={600}>{users?.length ?? 0} akun dibuat</Text>}
      size="xl"
      centered
    >
      <Stack gap="sm">
        <Alert color="orange" variant="light" title="Kata sandi awal hanya ditampilkan sekali">
          Unduh atau salin daftar ini sekarang lalu bagikan ke masing-masing pengguna. Setelah
          jendela ini ditutup, kata sandi awal tidak dapat dilihat lagi. Setiap pengguna wajib
          menggantinya saat pertama kali masuk.
        </Alert>
        <ScrollArea.Autosize mah={360}>
          <Table striped withTableBorder verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Nama</Table.Th>
                <Table.Th>Email</Table.Th>
                <Table.Th>Role</Table.Th>
                <Table.Th>Kata sandi awal</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {(users ?? []).map((u) => (
                <Table.Tr key={u.id}>
                  <Table.Td>{u.full_name}</Table.Td>
                  <Table.Td>{u.email}</Table.Td>
                  <Table.Td>{u.roles.map((r) => ROLE_LABEL[r]).join(', ')}</Table.Td>
                  <Table.Td ff="monospace">{u.temporary_password}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </ScrollArea.Autosize>
        {confirmClose && !kept && (
          <Text size="sm" c="red">
            Daftar belum diunduh atau disalin. Jika ditutup, kata sandi awal tidak dapat dilihat
            lagi; Anda perlu memakai "Buat sandi awal baru" pada tiap pengguna.
          </Text>
        )}
        <Group justify="flex-end">
          <Button variant="default" leftSection={<IconCopy size={16} />} onClick={() => void copy()}>
            Salin
          </Button>
          <Button leftSection={<IconDownload size={16} />} onClick={download}>
            Unduh daftar (CSV)
          </Button>
          {(kept || confirmClose) && (
            <Button color={kept ? 'teal' : 'red'} variant={kept ? 'filled' : 'light'} onClick={close}>
              {kept ? 'Selesai' : 'Tutup tanpa menyimpan'}
            </Button>
          )}
        </Group>
      </Stack>
    </Modal>
  )
}
