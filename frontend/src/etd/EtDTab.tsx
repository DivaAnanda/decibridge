import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Badge,
  Card,
  Center,
  Grid,
  Group,
  Loader,
  Progress,
  Stack,
  Tabs,
  Text,
  Title,
} from '@mantine/core'

import {
  getSummary,
  listAppraisals,
  listDomains,
  listReferences,
} from '../api/etd'
import { useAuth } from '../auth/useAuth'
import { useUnsavedChanges } from '../components/unsaved/useUnsavedChanges'
import { draftValidity } from './drafts'
import { CERTAINTY_COLOR, type DomainAggregate, type DomainSlug, type EtDAppraisal } from './types'
import { DomainCard } from './DomainCard'
import { DomainStatusIcon } from './DomainStatusIcon'
import { ReferencesPanel } from './ReferencesPanel'
import { UnsavedDomainModal } from './UnsavedDomainModal'
import { useEtDDrafts } from './useEtDDrafts'

interface Props {
  caseId: string
  caseIsLocked: boolean
}

export function EtDTab({ caseId, caseIsLocked }: Props): JSX.Element {
  const domainsQuery = useQuery({ queryKey: ['etd', 'domains'], queryFn: listDomains })
  const refsQuery = useQuery({ queryKey: ['references', caseId], queryFn: () => listReferences(caseId) })
  const appraisalsQuery = useQuery({
    queryKey: ['etd', caseId, 'appraisals'],
    queryFn: () => listAppraisals(caseId),
  })
  const summaryQuery = useQuery({
    queryKey: ['etd', caseId, 'summary'],
    queryFn: () => getSummary(caseId),
  })

  const aggregateBySlug = useMemo<Record<string, DomainAggregate | undefined>>(() => {
    const out: Record<string, DomainAggregate | undefined> = {}
    for (const d of summaryQuery.data?.per_domain ?? []) {
      out[d.domain_slug] = d
    }
    return out
  }, [summaryQuery.data])

  const { user, hasRole } = useAuth()
  const isMember = user !== null && hasRole('kft_member', 'ketua_kft')
  // Editing before the member's saved appraisals arrive would start from a
  // blank draft and could overwrite them on save.
  const canVote = !caseIsLocked && isMember && appraisalsQuery.isSuccess
  const readOnlyNote = caseIsLocked
    ? 'Kasus terkunci — penilaian read-only.'
    : !isMember
      ? 'Hanya Anggota KFT atau Ketua KFT yang dapat memberikan penilaian.'
      : appraisalsQuery.isError
        ? 'Penilaian Anda gagal dimuat. Muat ulang halaman sebelum mengisi.'
        : null
  const domains = domainsQuery.data ?? []

  const mine = useMemo<Partial<Record<DomainSlug, EtDAppraisal>>>(() => {
    const out: Partial<Record<DomainSlug, EtDAppraisal>> = {}
    for (const a of appraisalsQuery.data ?? []) {
      if (a.member.id === user?.id) out[a.domain_slug] = a
    }
    return out
  }, [appraisalsQuery.data, user?.id])

  const drafts = useEtDDrafts(caseId, mine)
  const [activeSlug, setActiveSlug] = useState<DomainSlug | null>(null)
  const [pendingSlug, setPendingSlug] = useState<DomainSlug | null>(null)
  const currentSlug = activeSlug ?? domains[0]?.slug ?? null
  const currentDomain = domains.find((d) => d.slug === currentSlug)

  const unsavedDomains = canVote
    ? domains.filter((d) => drafts.statusFor(d.slug) === 'unsaved')
    : []
  useUnsavedChanges(
    unsavedDomains.length > 0,
    `EtD: ${unsavedDomains.map((d) => `domain ${d.order}. ${d.display_name_id}`).join(', ')}`,
  )

  // Round 6 (3 Nov report): leaving a domain with unsaved input must ask.
  const requestDomain = (next: string | null): void => {
    if (!next || next === currentSlug) return
    if (unsavedDomains.some((d) => d.slug === currentSlug)) {
      setPendingSlug(next as DomainSlug)
      return
    }
    setActiveSlug(next as DomainSlug)
  }

  const moveToPending = (): void => {
    setActiveSlug(pendingSlug)
    setPendingSlug(null)
  }

  if (domainsQuery.isLoading || appraisalsQuery.isLoading) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    )
  }

  const overall = summaryQuery.data?.overall
  const completionPct = overall
    ? Math.round((overall.domains_completed / Math.max(overall.domains_total, 1)) * 100)
    : 0
  // A partial appraisal still produces a number (the mean of completed domains),
  // so it has to be labelled or it reads as a final evidence score.
  const isPartialAppraisal =
    overall !== undefined &&
    overall.domains_completed > 0 &&
    overall.domains_completed < overall.domains_total

  return (
    <Stack gap="lg">
      {overall && (
        <Card withBorder padding="lg" radius="md">
          <Group justify="space-between" mb="sm">
            <Title order={4}>Ringkasan EtD</Title>
            {overall.average_certainty && (
              <Badge color={CERTAINTY_COLOR[overall.average_certainty]} variant="filled" size="lg">
                Kepastian rata-rata: {overall.average_certainty}
              </Badge>
            )}
          </Group>
          <Grid>
            <Grid.Col span={{ base: 12, sm: 4 }}>
              <Card withBorder padding="md" radius="sm" bg="gray.0">
                <Group justify="space-between" gap="xs" wrap="nowrap">
                  <Text size="xs" c="dimmed">
                    Skor Kekuatan Bukti
                  </Text>
                  {isPartialAppraisal && (
                    <Badge color="orange" variant="light" size="sm">
                      Sementara
                    </Badge>
                  )}
                </Group>
                <Text size="xl" fw={700}>
                  {overall.evidence_strength_score ?? '—'} / 100
                </Text>
                <Text size="xs" c={isPartialAppraisal ? 'orange' : 'dimmed'} mt={4}>
                  {isPartialAppraisal
                    ? `Skor sementara — baru ${overall.domains_completed}/${overall.domains_total} domain. Belum dapat dipakai untuk rekomendasi.`
                    : 'Bobot 40% pada sintesis traffic-light'}
                </Text>
              </Card>
            </Grid.Col>
            <Grid.Col span={{ base: 12, sm: 4 }}>
              <Card withBorder padding="md" radius="sm" bg="gray.0">
                <Text size="xs" c="dimmed">
                  Domain Terisi
                </Text>
                <Text size="xl" fw={700}>
                  {overall.domains_completed} / {overall.domains_total}
                </Text>
                <Progress value={completionPct} mt="xs" size="sm" />
              </Card>
            </Grid.Col>
            <Grid.Col span={{ base: 12, sm: 4 }}>
              <Card withBorder padding="md" radius="sm" bg="gray.0">
                <Text size="xs" c="dimmed">
                  Total suara KFT
                </Text>
                <Text size="xl" fw={700}>
                  {(summaryQuery.data?.per_domain ?? []).reduce(
                    (sum, d) => sum + d.appraisal_count,
                    0,
                  )}
                </Text>
              </Card>
            </Grid.Col>
          </Grid>
        </Card>
      )}

      <ReferencesPanel caseId={caseId} caseIsLocked={caseIsLocked} />

      <Card withBorder padding="lg" radius="md">
        <Title order={4} mb={canVote ? 4 : 'md'}>
          9 Domain GRADE EtD
        </Title>
        {canVote && (
          <Group gap="lg" mb="md">
            <Text size="sm">
              Penilaian Anda: <b>{domains.filter((d) => mine[d.slug]).length}</b> /{' '}
              {domains.length} domain tersimpan
              {unsavedDomains.length > 0 && (
                <Text span c="orange" fw={600}>
                  {' '}
                  · {unsavedDomains.length} belum disimpan
                </Text>
              )}
            </Text>
            <Group gap="sm">
              {(['saved', 'unsaved', 'empty'] as const).map((status) => (
                <Group key={status} gap={4}>
                  <DomainStatusIcon status={status} />
                  <Text size="xs" c="dimmed">
                    {status === 'saved'
                      ? 'Tersimpan'
                      : status === 'unsaved'
                        ? 'Belum disimpan'
                        : 'Belum diisi'}
                  </Text>
                </Group>
              ))}
            </Group>
          </Group>
        )}
        <Tabs
          value={currentSlug}
          onChange={requestDomain}
          orientation="vertical"
          variant="pills"
        >
          <Tabs.List>
            {domains.map((d) => {
              const agg = aggregateBySlug[d.slug]
              const done = agg && agg.appraisal_count > 0
              return (
                <Tabs.Tab
                  key={d.slug}
                  value={d.slug}
                  leftSection={canVote ? <DomainStatusIcon status={drafts.statusFor(d.slug)} /> : undefined}
                  rightSection={
                    done && (
                      <Badge size="xs" variant="light">
                        {agg.appraisal_count}
                      </Badge>
                    )
                  }
                >
                  {d.order}. {d.display_name_id}
                </Tabs.Tab>
              )
            })}
          </Tabs.List>

          {domains.map((d) => (
            <Tabs.Panel key={d.slug} value={d.slug} pl="md">
              <DomainCard
                canVote={canVote}
                readOnlyNote={readOnlyNote}
                domain={d}
                references={refsQuery.data ?? []}
                otherAppraisals={(appraisalsQuery.data ?? []).filter(
                  (a) => a.domain_slug === d.slug && a.member.id !== user?.id,
                )}
                domainAggregate={aggregateBySlug[d.slug]}
                draft={drafts.draftFor(d.slug)}
                status={drafts.statusFor(d.slug)}
                isSaving={drafts.savingSlug === d.slug}
                onChange={(patch) => drafts.update(d.slug, patch)}
                onSave={() => drafts.save(d)}
                onDiscard={() => drafts.discard(d.slug)}
              />
            </Tabs.Panel>
          ))}
        </Tabs>
      </Card>

      <UnsavedDomainModal
        domain={pendingSlug ? currentDomain : undefined}
        canSave={currentSlug ? draftValidity(drafts.draftFor(currentSlug)).canSave : false}
        isSaving={drafts.savingSlug !== undefined}
        onStay={() => setPendingSlug(null)}
        onDiscard={() => {
          if (currentSlug) drafts.discard(currentSlug)
          moveToPending()
        }}
        onSaveAndMove={() => {
          if (currentDomain) drafts.save(currentDomain, moveToPending)
        }}
      />
    </Stack>
  )
}
