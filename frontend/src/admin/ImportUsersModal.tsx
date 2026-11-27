import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import {
  Alert,
  Badge,
  Button,
  FileInput,
  Group,
  List,
  Modal,
  ScrollArea,
  Stack,
  Table,
  Text,
} from '@mantine/core'
import { IconDownload, IconFileSpreadsheet, IconUsersPlus } from '@tabler/icons-react'

import { commitUserImport, downloadUserImportTemplate, previewUserImport } from '../api/admin'
import { saveFile } from './credentials'
import { ROLE_LABEL, type CreatedUser, type ImportPreview } from './types'

interface Props {
  opened: boolean
  onClose: () => void
  onCreated: (users: CreatedUser[]) => void
}

type ApiError = { response?: { data?: { detail?: string } & Partial<ImportPreview> } }

function detailOf(err: unknown): string {
  return (err as ApiError).response?.data?.detail ?? 'Terjadi kesalahan saat membaca file.'
}

export function ImportUsersModal({ opened, onClose, onCreated }: Props): JSX.Element {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)

  const reset = (): void => {
    setFile(null)
    setPreview(null)
    setFileError(null)
  }

  const close = (): void => {
    reset()
    onClose()
  }

  const template = useMutation({
    mutationFn: downloadUserImportTemplate,
    onSuccess: (blob) => saveFile(blob, 'template_pengguna_decibridge.xlsx'),
  })

  const check = useMutation({
    mutationFn: previewUserImport,
    onSuccess: (result) => {
      setPreview(result)
      setFileError(null)
    },
    onError: (err) => {
      setPreview(null)
      setFileError(detailOf(err))
    },
  })

  const commit = useMutation({
    mutationFn: commitUserImport,
    onSuccess: (users) => {
      reset()
      onCreated(users)
    },
    onError: (err) => {
      // Someone may have registered an email between preview and commit.
      const data = (err as ApiError).response?.data
      if (data?.rows) setPreview(data as ImportPreview)
      setFileError(detailOf(err))
    },
  })

  const choose = (next: File | null): void => {
    setFile(next)
    setPreview(null)
    setFileError(null)
    if (next) check.mutate(next)
  }

  const ready = preview !== null && preview.error_count === 0 && preview.valid_count > 0

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={<Text fw={600}>Impor Pengguna dari Excel</Text>}
      size="xl"
      centered
    >
      <Stack gap="sm">
        <List size="sm" type="ordered">
          <List.Item>Unduh template, isi satu pengguna per baris (email, nama lengkap, role).</List.Item>
          <List.Item>Pilih file yang sudah diisi. Sistem memeriksa setiap baris dulu.</List.Item>
          <List.Item>Jika semua baris benar, klik "Buat akun". Kata sandi awal ditampilkan sekali.</List.Item>
        </List>
        <Group>
          <Button
            variant="light"
            leftSection={<IconDownload size={16} />}
            loading={template.isPending}
            onClick={() => template.mutate()}
          >
            Unduh template
          </Button>
        </Group>
        <FileInput
          label="File pengguna"
          placeholder="Pilih file .xlsx atau .csv"
          accept=".xlsx,.csv"
          leftSection={<IconFileSpreadsheet size={16} />}
          value={file}
          onChange={choose}
          clearable
        />

        {check.isPending && <Text size="sm">Memeriksa file...</Text>}
        {fileError && (
          <Alert color="red" variant="light">
            {fileError}
          </Alert>
        )}

        {preview && (
          <>
            <Group gap="xs">
              <Badge color="teal" variant="light">
                {preview.valid_count} baris siap
              </Badge>
              {preview.error_count > 0 && (
                <Badge color="red" variant="light">
                  {preview.error_count} baris bermasalah
                </Badge>
              )}
            </Group>
            {preview.error_count > 0 && (
              <Text size="sm" c="red">
                Belum ada akun yang dibuat. Perbaiki baris bertanda merah di file, simpan, lalu pilih
                file itu lagi.
              </Text>
            )}
            <ScrollArea.Autosize mah={320}>
              <Table striped withTableBorder verticalSpacing="xs">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Baris</Table.Th>
                    <Table.Th>Email</Table.Th>
                    <Table.Th>Nama</Table.Th>
                    <Table.Th>Role</Table.Th>
                    <Table.Th>Catatan</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {preview.rows.map((r) => (
                    <Table.Tr key={r.row} bg={r.errors.length ? 'red.0' : undefined}>
                      <Table.Td>{r.row}</Table.Td>
                      <Table.Td>{r.email}</Table.Td>
                      <Table.Td>{r.full_name}</Table.Td>
                      <Table.Td>{r.roles.map((x) => ROLE_LABEL[x]).join(', ')}</Table.Td>
                      <Table.Td>
                        {r.errors.length ? (
                          <Text size="xs" c="red">
                            {r.errors.join(' ')}
                          </Text>
                        ) : (
                          <Text size="xs" c="teal">
                            Siap
                          </Text>
                        )}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </ScrollArea.Autosize>
          </>
        )}

        <Group justify="flex-end">
          <Button variant="default" onClick={close}>
            Batal
          </Button>
          <Button
            leftSection={<IconUsersPlus size={16} />}
            disabled={!ready || !file}
            loading={commit.isPending}
            onClick={() => file && commit.mutate(file)}
          >
            Buat {preview?.valid_count ?? 0} akun
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
