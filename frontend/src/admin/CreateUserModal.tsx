import { useMutation } from '@tanstack/react-query'
import { Button, Group, Modal, MultiSelect, Stack, Text, TextInput } from '@mantine/core'
import { useForm } from '@mantine/form'
import { IconUserPlus } from '@tabler/icons-react'

import { createUser } from '../api/admin'
import { ROLE_OPTIONS, type AdminUserCreate, type CreatedUser } from './types'

interface Props {
  opened: boolean
  onClose: () => void
  onCreated: (user: CreatedUser) => void
}

type FieldErrors = Partial<Record<keyof AdminUserCreate, string[]>>

const EMPTY: AdminUserCreate = {
  email: '',
  full_name: '',
  nip: '',
  institution: '',
  roles: ['kft_member'],
}

export function CreateUserModal({ opened, onClose, onCreated }: Props): JSX.Element {
  const form = useForm<AdminUserCreate>({
    initialValues: EMPTY,
    validate: {
      email: (v) => (/^\S+@\S+\.\S+$/.test(v.trim()) ? null : 'Masukkan email yang valid.'),
      full_name: (v) => (v.trim() ? null : 'Nama lengkap wajib diisi.'),
      roles: (v) => (v.length > 0 ? null : 'Pilih minimal satu role.'),
    },
  })

  const close = (): void => {
    form.reset()
    onClose()
  }

  const mutation = useMutation({
    mutationFn: (values: AdminUserCreate) => createUser(values),
    onSuccess: (user) => {
      form.reset()
      onCreated(user)
    },
    onError: (err: { response?: { data?: FieldErrors & { detail?: string } } }) => {
      const data = err.response?.data ?? {}
      form.setErrors({
        email: data.email?.join(' '),
        full_name: data.full_name?.join(' '),
        roles: data.roles?.join(' '),
        nip: data.nip?.join(' '),
        institution: data.institution?.join(' '),
      })
    },
  })

  return (
    <Modal opened={opened} onClose={close} title={<Text fw={600}>Tambah Pengguna</Text>} centered>
      <form onSubmit={form.onSubmit((values) => mutation.mutate(values))}>
        <Stack gap="sm">
          <TextInput label="Email" withAsterisk placeholder="nama@rumahsakit.id" {...form.getInputProps('email')} />
          <TextInput label="Nama lengkap" withAsterisk placeholder="apt. Nama Lengkap" {...form.getInputProps('full_name')} />
          <MultiSelect
            label="Role"
            withAsterisk
            data={ROLE_OPTIONS}
            comboboxProps={{ withinPortal: true }}
            {...form.getInputProps('roles')}
          />
          <TextInput label="NIP" placeholder="Opsional" {...form.getInputProps('nip')} />
          <TextInput label="Institusi" placeholder="Opsional" {...form.getInputProps('institution')} />
          <Text size="xs" c="dimmed">
            Kata sandi awal dibuat oleh sistem dan ditampilkan sekali setelah akun dibuat. Pengguna
            wajib menggantinya saat pertama kali masuk.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              Batal
            </Button>
            <Button type="submit" leftSection={<IconUserPlus size={16} />} loading={mutation.isPending}>
              Buat Akun
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}
