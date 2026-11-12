import { useState, type ReactNode } from 'react'
import { useParams, Link as RouterLink } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Center,
  Divider,
  Grid,
  Group,
  Loader,
  Menu,
  Modal,
  Stack,
  Tabs,
  Text,
  Textarea,
  Title,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import {
  IconArrowLeft,
  IconBulb,
  IconCalculator,
  IconChartDots,
  IconChevronDown,
  IconCoin,
  IconFileText,
  IconHistory,
  IconReportAnalytics,
  IconScale,
  IconShieldCheck,
} from '@tabler/icons-react'

import { getCase, transitionCase } from '../api/cases'
import { CaseMetadataView } from '../cases/CaseMetadataView'
import { IntegrityAlert } from '../cases/IntegrityAlert'
import {
  PERSPECTIVE_LABEL_ID,
  STATUS_COLOR,
  STATUS_LABEL_ID,
  TRANSITION_HELP_ID,
  TRANSITION_LABEL_ID,
  hasCaseContent,
  type AllowedTransition,
  type CaseDetail,
} from '../cases/types'
import { EconTab } from '../econ/EconTab'
import { EconBIATab } from '../econ/EconBIATab'
import { EconPSATab } from '../econ/EconPSATab'
import { EtDTab } from '../etd/EtDTab'
import { RecommendationTab } from '../recommendation/RecommendationTab'
import { ApprovalTab } from '../approval/ApprovalTab'
import { PolicyBriefTab } from '../policy_brief/PolicyBriefTab'
import { VersioningTab } from '../versioning/VersioningTab'
import { useConfirmLeave } from '../components/unsaved/useUnsavedChanges'

interface SummaryFieldProps {
  label: string
  children: ReactNode
}

function SummaryField({ label, children }: SummaryFieldProps): JSX.Element {
  return (
    <Stack gap={2}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text>{children}</Text>
    </Stack>
  )
}

interface PanelProps {
  data: CaseDetail
}

function OverviewPanel({ data }: PanelProps): JSX.Element {
  return (
    <Stack gap="md">
      <Card withBorder padding="lg" radius="md">
        <Group justify="space-between" mb="sm">
          <Stack gap={2}>
            <Text size="xs" c="dimmed" ff="monospace">
              {data.case_id}
            </Text>
            <Title order={3}>{data.case_title}</Title>
          </Stack>
          <Badge color={STATUS_COLOR[data.status]} variant="filled" size="lg">
            {STATUS_LABEL_ID[data.status]}
          </Badge>
        </Group>

        <Grid mt="md">
          <Grid.Col span={6}>
            <SummaryField label="Intervensi">{data.technology}</SummaryField>
          </Grid.Col>
          <Grid.Col span={6}>
            <SummaryField label="Komparator">{data.comparator}</SummaryField>
          </Grid.Col>
          <Grid.Col span={12}>
            <SummaryField label="Indikasi">{data.indication}</SummaryField>
          </Grid.Col>
          {data.population && (
            <Grid.Col span={12}>
              <SummaryField label="Populasi">{data.population}</SummaryField>
            </Grid.Col>
          )}
          {data.setting && (
            <Grid.Col span={6}>
              <SummaryField label="Setting">{data.setting}</SummaryField>
            </Grid.Col>
          )}
          <Grid.Col span={6}>
            <SummaryField label="Perspektif">
              {PERSPECTIVE_LABEL_ID[data.perspective] ?? data.perspective}
            </SummaryField>
          </Grid.Col>
          <Grid.Col span={6}>
            <SummaryField label="Dibuat oleh">{data.created_by.full_name}</SummaryField>
          </Grid.Col>
          <Grid.Col span={6}>
            <SummaryField label="Dibuat pada">
              {new Date(data.created_at).toLocaleString('id-ID')}
            </SummaryField>
          </Grid.Col>
        </Grid>
      </Card>

      <Card withBorder padding="lg" radius="md">
        <Title order={4} mb="sm">
          Pertanyaan Keputusan (PICO)
        </Title>
        {data.decision_questions.length === 0 ? (
          <Text c="dimmed" size="sm">
            Belum ada pertanyaan keputusan.
          </Text>
        ) : (
          <Stack gap="md">
            {data.decision_questions.map((q) => (
              <Card key={q.id} withBorder padding="md" radius="sm">
                <Text fw={500}>
                  Q{q.order}: {q.question_text}
                </Text>
                <Divider my="xs" />
                <Grid>
                  <Grid.Col span={6}>
                    <SummaryField label="Populasi (P)">{q.pico_population || '—'}</SummaryField>
                  </Grid.Col>
                  <Grid.Col span={6}>
                    <SummaryField label="Intervensi (I)">{q.pico_intervention || '—'}</SummaryField>
                  </Grid.Col>
                  <Grid.Col span={6}>
                    <SummaryField label="Komparator (C)">{q.pico_comparator || '—'}</SummaryField>
                  </Grid.Col>
                  <Grid.Col span={6}>
                    <SummaryField label="Outcome (O)">{q.pico_outcome || '—'}</SummaryField>
                  </Grid.Col>
                </Grid>
              </Card>
            ))}
          </Stack>
        )}
      </Card>
    </Stack>
  )
}

/** Round 5 item 4: say which locked version a draft is revising, and why. */
function RevisionAlert({ data }: PanelProps): JSX.Element | null {
  const latest = data.versions[0]
  if (!latest || latest.trigger !== 'revision_requested' || data.is_locked) return null
  const revises = (latest.diff as { revises_version?: string } | null)?.revises_version
  const name = revises ? `v${revises}` : 'versi terkunci sebelumnya'
  return (
    <Alert color="blue" variant="light" title={`Revisi dari ${name} sedang berjalan`}>
      <Text size="sm">
        Versi {name} tetap tersimpan tanpa perubahan di tab Versi. Kasus ini akan dikunci sebagai
        versi baru. Alasan revisi: {latest.lock_reason || '-'}
      </Text>
    </Alert>
  )
}

export function CaseDetailPage(): JSX.Element {
  const { caseId = '' } = useParams<{ caseId: string }>()
  const queryClient = useQueryClient()

  const [pendingTransition, setPendingTransition] = useState<AllowedTransition | null>(null)
  const [reason, setReason] = useState('')
  // Keyed by case so moving from one case to another starts on Ringkasan.
  const [tabState, setTabState] = useState<{ caseId: string; tab: string | null }>({
    caseId,
    tab: 'overview',
  })
  const activeTab = tabState.caseId === caseId ? tabState.tab : 'overview'
  const confirmLeave = useConfirmLeave()

  // Tabs unmount on leave (keepMounted={false}), so leaving one with unsaved
  // input would drop it silently.
  const changeTab = (next: string | null): void => {
    if (next === activeTab) return
    void confirmLeave().then((leave) => {
      if (leave) setTabState({ caseId, tab: next })
    })
  }

  const { data, isLoading, isError } = useQuery({
    queryKey: ['case', caseId],
    queryFn: () => getCase(caseId),
    enabled: caseId.length > 0,
  })

  const transitionMutation = useMutation({
    mutationFn: (input: { action: string; reason: string }) =>
      transitionCase(caseId, input.action, input.reason),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['case', caseId] })
      void queryClient.invalidateQueries({ queryKey: ['cases'] })
      void queryClient.invalidateQueries({ queryKey: ['versions', caseId] })
      void queryClient.invalidateQueries({ queryKey: ['archive', caseId] })
      notifications.show({ color: 'teal', message: 'Status kasus diperbarui.' })
      setPendingTransition(null)
      setReason('')
    },
    onError: (err: { response?: { data?: { detail?: string; missing?: string[] } } }) => {
      const data = err.response?.data
      // Phase V3: an incomplete dossier returns 422 + the checklist gaps.
      const missing = data?.missing?.length ? `\nKurang: ${data.missing.join('; ')}` : ''
      notifications.show({
        color: data?.missing?.length ? 'orange' : 'red',
        title: data?.missing?.length ? 'Dossier belum lengkap' : 'Gagal mengubah status',
        message: `${data?.detail ?? 'Terjadi kesalahan.'}${missing}`,
      })
    },
  })

  if (isLoading) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    )
  }

  if (isError || !data) {
    return (
      <Stack gap="md">
        <Anchor component={RouterLink} to="/cases">
          ← Kembali ke daftar kasus
        </Anchor>
        <Text c="red">Kasus tidak ditemukan atau gagal dimuat.</Text>
      </Stack>
    )
  }

  if (!hasCaseContent(data)) {
    return <CaseMetadataView data={data} />
  }

  const handleTransition = (t: AllowedTransition): void => {
    if (t.requires_reason) {
      setPendingTransition(t)
    } else {
      transitionMutation.mutate({ action: t.name, reason: '' })
    }
  }

  const confirmTransitionWithReason = (): void => {
    if (!pendingTransition) return
    if (reason.trim().length === 0) {
      notifications.show({ color: 'red', message: 'Alasan wajib diisi.' })
      return
    }
    transitionMutation.mutate({ action: pendingTransition.name, reason })
  }

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Anchor component={RouterLink} to="/cases" size="sm">
          <Group gap={4}>
            <IconArrowLeft size={14} />
            Kembali ke daftar kasus
          </Group>
        </Anchor>
        {data.allowed_transitions.length > 0 && (
          <Menu position="bottom-end" withinPortal>
            <Menu.Target>
              <Button rightSection={<IconChevronDown size={14} />}>Tindakan</Button>
            </Menu.Target>
            <Menu.Dropdown>
              {data.allowed_transitions.map((t) => (
                <Menu.Item key={t.name} onClick={() => handleTransition(t)}>
                  {TRANSITION_LABEL_ID[t.name] ?? t.name}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        )}
      </Group>

      <IntegrityAlert caseDetail={data} />
      <RevisionAlert data={data} />

      <Tabs key={data.case_id} value={activeTab} onChange={changeTab} keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="overview" leftSection={<IconFileText size={14} />}>
            Ringkasan
          </Tabs.Tab>
          <Tabs.Tab value="cea" leftSection={<IconCalculator size={14} />}>
            Analisis Ekonomi
          </Tabs.Tab>
          <Tabs.Tab value="bia" leftSection={<IconCoin size={14} />}>
            BIA
          </Tabs.Tab>
          <Tabs.Tab value="psa" leftSection={<IconChartDots size={14} />}>
            PSA
          </Tabs.Tab>
          <Tabs.Tab value="etd" leftSection={<IconScale size={14} />}>
            EtD (9 domain)
          </Tabs.Tab>
          <Tabs.Tab value="recommendation" leftSection={<IconBulb size={14} />}>
            Rekomendasi
          </Tabs.Tab>
          <Tabs.Tab value="approval" leftSection={<IconShieldCheck size={14} />}>
            Sign-Off
          </Tabs.Tab>
          <Tabs.Tab value="policy_brief" leftSection={<IconReportAnalytics size={14} />}>
            Brief
          </Tabs.Tab>
          <Tabs.Tab value="versions" leftSection={<IconHistory size={14} />}>
            Versi
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="overview" pt="md">
          <OverviewPanel data={data} />
        </Tabs.Panel>
        <Tabs.Panel value="cea" pt="md">
          <EconTab caseId={data.case_id} caseIsLocked={data.is_locked} />
        </Tabs.Panel>
        <Tabs.Panel value="bia" pt="md">
          <EconBIATab caseId={data.case_id} caseIsLocked={data.is_locked} />
        </Tabs.Panel>
        <Tabs.Panel value="psa" pt="md">
          <EconPSATab caseId={data.case_id} caseIsLocked={data.is_locked} />
        </Tabs.Panel>
        <Tabs.Panel value="etd" pt="md">
          <EtDTab caseId={data.case_id} caseIsLocked={data.is_locked} />
        </Tabs.Panel>
        <Tabs.Panel value="recommendation" pt="md">
          <RecommendationTab
            caseId={data.case_id}
            caseIsLocked={data.is_locked}
            caseIsEditable={data.is_editable}
          />
        </Tabs.Panel>
        <Tabs.Panel value="approval" pt="md">
          <ApprovalTab caseId={data.case_id} caseStatus={data.status} />
        </Tabs.Panel>
        <Tabs.Panel value="policy_brief" pt="md">
          <PolicyBriefTab caseId={data.case_id} caseStatus={data.status} />
        </Tabs.Panel>
        <Tabs.Panel value="versions" pt="md">
          <VersioningTab caseId={data.case_id} caseStatus={data.status} />
        </Tabs.Panel>
      </Tabs>

      <Modal
        opened={pendingTransition !== null}
        onClose={() => {
          setPendingTransition(null)
          setReason('')
        }}
        title={pendingTransition ? TRANSITION_LABEL_ID[pendingTransition.name] : ''}
        centered
      >
        <Stack>
          {pendingTransition && TRANSITION_HELP_ID[pendingTransition.name] && (
            <Text size="sm">{TRANSITION_HELP_ID[pendingTransition.name]}</Text>
          )}
          <Text size="sm">Tindakan ini memerlukan alasan. Mohon jelaskan secara singkat.</Text>
          <Textarea
            label="Alasan"
            withAsterisk
            value={reason}
            onChange={(e) => setReason(e.currentTarget.value)}
            placeholder="Alasan..."
            minRows={3}
            autosize
            required
          />
          <Group justify="flex-end">
            <Button
              variant="default"
              onClick={() => {
                setPendingTransition(null)
                setReason('')
              }}
            >
              Batal
            </Button>
            <Button onClick={confirmTransitionWithReason} loading={transitionMutation.isPending}>
              Lanjutkan
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  )
}
