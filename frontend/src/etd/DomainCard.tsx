import {
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Grid,
  Group,
  MultiSelect,
  Radio,
  Select,
  Stack,
  Text,
  Textarea,
  Title,
} from '@mantine/core'
import { IconArrowBackUp, IconDeviceFloppy } from '@tabler/icons-react'

import { draftValidity, type AppraisalDraft, type DomainStatus } from './drafts'
import { DOMAIN_STATUS_COLOR, DOMAIN_STATUS_LABEL } from './DomainStatusIcon'
import {
  CERTAINTY_COLOR,
  CERTAINTY_OPTIONS,
  JUDGEMENT_OPTIONS,
  type Certainty,
  type DomainAggregate,
  type EtDAppraisal,
  type EtDDomain,
  type Judgement,
  type ReferenceCitation,
} from './types'

interface Props {
  canVote: boolean
  readOnlyNote: string | null
  domain: EtDDomain
  references: ReferenceCitation[]
  otherAppraisals: EtDAppraisal[]
  domainAggregate: DomainAggregate | undefined
  draft: AppraisalDraft
  status: DomainStatus
  isSaving: boolean
  onChange: (patch: Partial<AppraisalDraft>) => void
  onSave: () => void
  onDiscard: () => void
}

export function DomainCard({
  canVote,
  readOnlyNote,
  domain,
  references,
  otherAppraisals,
  domainAggregate,
  draft,
  status,
  isSaving,
  onChange,
  onSave,
  onDiscard,
}: Props): JSX.Element {
  const { isAppraised, isJustified, canSave } = draftValidity(draft)
  const isDirty = status === 'unsaved'

  const refOptions = references.map((r) => ({
    value: String(r.id),
    label: r.citation_text.slice(0, 80),
  }))

  return (
    <Card withBorder padding="lg" radius="md">
      <Stack gap="md">
        <Box>
          <Group justify="space-between">
            <Group gap="xs">
              <Title order={4}>
                {domain.order}. {domain.display_name_id}
              </Title>
              {canVote && (
                <Badge color={DOMAIN_STATUS_COLOR[status]} variant="light">
                  {DOMAIN_STATUS_LABEL[status]}
                </Badge>
              )}
            </Group>
            {domainAggregate && domainAggregate.appraisal_count > 0 && (
              <Badge variant="light" size="lg">
                Skor: {domainAggregate.combined_domain_score ?? '—'} · {domainAggregate.appraisal_count} suara
              </Badge>
            )}
          </Group>
          {domain.description && (
            <Text size="sm" c="dimmed" mt={4}>
              {domain.description}
            </Text>
          )}
          {domain.prompt_text_id && (
            <Card withBorder padding="sm" radius="sm" mt="sm" bg="blue.0">
              <Text size="sm" fs="italic">
                {domain.prompt_text_id}
              </Text>
            </Card>
          )}
        </Box>

        {!canVote && readOnlyNote && (
          <Text size="xs" c="dimmed">
            {readOnlyNote}
          </Text>
        )}

        {canVote && (
          <Stack gap="md">
            <Radio.Group
              label="Penilaian Anda"
              value={draft.judgement === null ? null : String(draft.judgement)}
              onChange={(v) => onChange({ judgement: Number(v) as Judgement })}
            >
              <Group gap="md" mt="xs">
                {JUDGEMENT_OPTIONS.map((opt) => (
                  <Radio key={opt.value} value={String(opt.value)} label={opt.label} />
                ))}
              </Group>
            </Radio.Group>

            <Grid>
              <Grid.Col span={{ base: 12, sm: 6 }}>
                <Select
                  label="Kepastian bukti (GRADE)"
                  data={CERTAINTY_OPTIONS}
                  value={draft.certainty}
                  placeholder="Pilih tingkat kepastian..."
                  data-testid="certainty-select"
                  onChange={(v) => onChange({ certainty: v as Certainty | null })}
                  allowDeselect={false}
                />
              </Grid.Col>
              <Grid.Col span={{ base: 12, sm: 6 }}>
                <MultiSelect
                  label="Referensi pendukung"
                  placeholder={refOptions.length === 0 ? 'Belum ada referensi' : 'Pilih...'}
                  data={refOptions}
                  value={draft.refIds}
                  onChange={(refIds) => onChange({ refIds })}
                  searchable
                  disabled={refOptions.length === 0}
                />
              </Grid.Col>
            </Grid>

            <Textarea
              label="Pertimbangan (narasi)"
              placeholder="Penjelasan singkat alasan penilaian Anda..."
              autosize
              minRows={2}
              value={draft.narrative}
              onChange={(e) => onChange({ narrative: e.currentTarget.value })}
            />

            <Group justify="flex-end" align="center">
              {isDirty && (
                <Text size="xs" c="orange" fw={500}>
                  Ada perubahan yang belum disimpan.
                </Text>
              )}
              {!isAppraised && (
                <Text size="xs" c="dimmed">
                  Pilih penilaian dan tingkat kepastian terlebih dahulu.
                </Text>
              )}
              {isAppraised && !isJustified && (
                <Text size="xs" c="dimmed">
                  Pilih minimal satu referensi, atau tuliskan pertimbangan sebagai
                  justifikasi.
                </Text>
              )}
              {isDirty && (
                <Button
                  variant="subtle"
                  color="gray"
                  leftSection={<IconArrowBackUp size={16} />}
                  onClick={onDiscard}
                  disabled={isSaving}
                >
                  Batalkan perubahan
                </Button>
              )}
              <Button
                leftSection={<IconDeviceFloppy size={16} />}
                loading={isSaving}
                disabled={!canSave || !isDirty}
                onClick={onSave}
              >
                Simpan Penilaian Saya
              </Button>
            </Group>
          </Stack>
        )}

        {otherAppraisals.length > 0 && (
          <>
            <Divider label="Penilaian anggota lain" labelPosition="left" />
            <Stack gap="xs">
              {otherAppraisals.map((a) => (
                <Card key={a.id} withBorder padding="sm" radius="sm">
                  <Group justify="space-between">
                    <Text size="sm" fw={500}>
                      {a.member.full_name}
                    </Text>
                    <Group gap="xs">
                      <Badge variant="light">{a.judgement_label}</Badge>
                      <Badge variant="light" color={CERTAINTY_COLOR[a.certainty]}>
                        {a.certainty_label}
                      </Badge>
                    </Group>
                  </Group>
                  {a.narrative && (
                    <Text size="sm" c="dimmed" mt={4}>
                      {a.narrative}
                    </Text>
                  )}
                </Card>
              ))}
            </Stack>
          </>
        )}
      </Stack>
    </Card>
  )
}
