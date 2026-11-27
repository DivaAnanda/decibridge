import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { Alert, Button, Card, Group, PasswordInput, Stack, Text, Title } from '@mantine/core'
import { useForm } from '@mantine/form'
import { notifications } from '@mantine/notifications'
import { IconKey } from '@tabler/icons-react'

import { changePassword } from '../api/auth'
import { useAuth } from '../auth/useAuth'

const MIN_LENGTH = 8

interface Values {
  current: string
  next: string
  confirm: string
}

type FieldErrors = Partial<Record<'current_password' | 'new_password', string[]>>

export function ChangePasswordPage(): JSX.Element {
  const { user, refresh } = useAuth()
  const navigate = useNavigate()
  const isForced = user?.must_change_password ?? false

  const form = useForm<Values>({
    initialValues: { current: '', next: '', confirm: '' },
    validate: {
      current: (v) => (v ? null : 'Isi kata sandi saat ini.'),
      next: (v, values) =>
        v.length < MIN_LENGTH
          ? `Minimal ${MIN_LENGTH} karakter.`
          : v === values.current
            ? 'Kata sandi baru harus berbeda dari yang sekarang.'
            : null,
      confirm: (v, values) => (v === values.next ? null : 'Ulangi kata sandi baru dengan sama persis.'),
    },
  })

  const mutation = useMutation({
    mutationFn: (values: Values) => changePassword(values.current, values.next),
    onSuccess: async () => {
      await refresh()
      notifications.show({ color: 'teal', message: 'Kata sandi berhasil diganti.' })
      navigate('/dashboard', { replace: true })
    },
    onError: (err: { response?: { data?: FieldErrors } }) => {
      const data = err.response?.data
      form.setErrors({
        current: data?.current_password?.join(' '),
        next: data?.new_password?.join(' '),
      })
      if (!data?.current_password && !data?.new_password) {
        notifications.show({ color: 'red', message: 'Gagal mengganti kata sandi.' })
      }
    },
  })

  return (
    <Stack maw={480} gap="md">
      <Title order={2}>Ganti Kata Sandi</Title>
      {isForced && (
        <Alert color="orange" variant="light" title="Wajib ganti kata sandi">
          Akun Anda memakai kata sandi awal dari administrator. Tetapkan kata sandi Anda sendiri
          sebelum memakai DeciBridge.
        </Alert>
      )}
      <Card withBorder padding="lg" radius="md">
        <form onSubmit={form.onSubmit((values) => mutation.mutate(values))}>
          <Stack gap="sm">
            <PasswordInput
              label={isForced ? 'Kata sandi awal (dari administrator)' : 'Kata sandi saat ini'}
              autoComplete="current-password"
              {...form.getInputProps('current')}
            />
            <PasswordInput
              label="Kata sandi baru"
              description={`Minimal ${MIN_LENGTH} karakter, jangan hanya angka atau kata umum.`}
              autoComplete="new-password"
              {...form.getInputProps('next')}
            />
            <PasswordInput
              label="Ulangi kata sandi baru"
              autoComplete="new-password"
              {...form.getInputProps('confirm')}
            />
            <Group justify="flex-end" mt="xs">
              <Button type="submit" leftSection={<IconKey size={16} />} loading={mutation.isPending}>
                Simpan Kata Sandi
              </Button>
            </Group>
          </Stack>
        </form>
      </Card>
      <Text size="xs" c="dimmed">
        Kata sandi hanya Anda yang tahu. Administrator tidak dapat melihatnya.
      </Text>
    </Stack>
  )
}
