import { Button, Group, Modal, Stack, Text } from '@mantine/core'
import { IconAlertTriangle, IconDeviceFloppy } from '@tabler/icons-react'

import type { EtDDomain } from './types'

interface Props {
  domain: EtDDomain | undefined
  canSave: boolean
  isSaving: boolean
  onStay: () => void
  onDiscard: () => void
  onSaveAndMove: () => void
}

export function UnsavedDomainModal({
  domain,
  canSave,
  isSaving,
  onStay,
  onDiscard,
  onSaveAndMove,
}: Props): JSX.Element {
  return (
    <Modal
      opened={domain !== undefined}
      onClose={onStay}
      size="lg"
      centered
      title={
        <Group gap="xs">
          <IconAlertTriangle size={18} color="var(--mantine-color-orange-6)" />
          <Text fw={600}>Penilaian belum disimpan</Text>
        </Group>
      }
    >
      <Stack gap="sm">
        <Text size="sm">
          Perubahan Anda pada domain{' '}
          <b>
            {domain?.order}. {domain?.display_name_id}
          </b>{' '}
          belum disimpan.
        </Text>
        {!canSave && (
          <Text size="sm" c="orange">
            Belum dapat disimpan: pilih penilaian dan tingkat kepastian, lalu isi pertimbangan atau
            pilih referensi.
          </Text>
        )}
        <Group justify="flex-end" mt="xs">
          <Button variant="light" color="red" onClick={onDiscard} disabled={isSaving}>
            Buang perubahan
          </Button>
          <Button variant="default" onClick={onStay} disabled={isSaving}>
            Tetap di sini
          </Button>
          <Button
            leftSection={<IconDeviceFloppy size={16} />}
            onClick={onSaveAndMove}
            disabled={!canSave}
            loading={isSaving}
            data-autofocus
          >
            Simpan lalu pindah
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
