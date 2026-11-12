import { Tooltip } from '@mantine/core'
import { IconAlertCircleFilled, IconCircleCheckFilled, IconCircleDashed } from '@tabler/icons-react'

import type { DomainStatus } from './drafts'

export const DOMAIN_STATUS_LABEL: Record<DomainStatus, string> = {
  saved: 'Tersimpan',
  unsaved: 'Belum disimpan',
  empty: 'Belum diisi',
}

export const DOMAIN_STATUS_COLOR: Record<DomainStatus, string> = {
  saved: 'teal',
  unsaved: 'orange',
  empty: 'gray',
}

export function DomainStatusIcon({ status }: { status: DomainStatus }): JSX.Element {
  const color = `var(--mantine-color-${DOMAIN_STATUS_COLOR[status]}-6)`
  const label = DOMAIN_STATUS_LABEL[status]
  const icon =
    status === 'saved' ? (
      <IconCircleCheckFilled size={16} color={color} aria-label={label} />
    ) : status === 'unsaved' ? (
      <IconAlertCircleFilled size={16} color={color} aria-label={label} />
    ) : (
      <IconCircleDashed size={16} color={color} aria-label={label} />
    )
  return (
    <Tooltip label={label} withArrow>
      <span style={{ display: 'inline-flex' }}>{icon}</span>
    </Tooltip>
  )
}
