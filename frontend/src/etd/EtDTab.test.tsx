import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MantineProvider } from '@mantine/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom'

import { EtDTab } from './EtDTab'
import type { EtDAppraisal, EtDDomain } from './types'
import * as etdApi from '../api/etd'
import { UnsavedChangesProvider } from '../components/unsaved/UnsavedChangesProvider'

const ME = { id: 7, full_name: 'dr. Indah Permata' }
const CASE_ID = 'ARNI_ACEI_031126'

vi.mock('../auth/useAuth', () => ({
  useAuth: () => ({
    user: ME,
    hasRole: (...roles: string[]) => roles.includes('kft_member'),
  }),
}))

vi.mock('../api/etd', () => ({
  listDomains: vi.fn(),
  listReferences: vi.fn(),
  listAppraisals: vi.fn(),
  getSummary: vi.fn(),
  upsertAppraisal: vi.fn(),
  createReference: vi.fn(),
  updateReference: vi.fn(),
  deleteReference: vi.fn(),
}))

function domain(id: number, slug: EtDDomain['slug'], name: string): EtDDomain {
  return {
    id,
    slug,
    display_name_id: name,
    display_name_en: name,
    description: '',
    prompt_text_id: '',
    order: id,
  }
}

const SAVED: EtDAppraisal = {
  id: 11,
  case: 1,
  domain: 2,
  domain_slug: 'desirable_effects',
  member: ME as EtDAppraisal['member'],
  judgement: 0,
  judgement_label: 'Tidak',
  certainty: 'very_low',
  certainty_label: 'Sangat rendah',
  narrative: 'Manfaat moderat.',
  references: [],
  created_at: '',
  updated_at: '',
}

let serverAppraisals: EtDAppraisal[] = []

function providers(children: JSX.Element): JSX.Element {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return (
    <MantineProvider env="test">
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </MantineProvider>
  )
}

function renderTab(): void {
  render(providers(<EtDTab caseId={CASE_ID} caseIsLocked={false} />))
}

function renderTabInApp(): void {
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <UnsavedChangesProvider>
            <Link to="/dashboard">Beranda</Link>
            <EtDTab caseId={CASE_ID} caseIsLocked={false} />
          </UnsavedChangesProvider>
        ),
      },
    ],
    { initialEntries: [`/cases/${CASE_ID}`] },
  )
  render(providers(<RouterProvider router={router} />))
}

const domainTab = (name: RegExp): HTMLElement => screen.getByRole('tab', { name })
const DESIRED = /Efek yang Diinginkan/
const UNDESIRED = /Tidak Diinginkan/

function activePanel(): HTMLElement {
  return screen.getByRole('tabpanel')
}

function narrativeField(): HTMLElement {
  return within(activePanel()).getByLabelText('Pertimbangan (narasi)')
}

async function loaded(): Promise<void> {
  await screen.findByText('Manfaat moderat.', { selector: 'textarea' })
}

describe('EtDTab unsaved appraisals (report of 3 Nov 2026)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    serverAppraisals = [SAVED]
    vi.mocked(etdApi.listDomains).mockResolvedValue([
      domain(2, 'desirable_effects', 'Efek yang Diinginkan'),
      domain(3, 'undesirable_effects', 'Efek yang Tidak Diinginkan'),
    ])
    vi.mocked(etdApi.listReferences).mockResolvedValue([])
    vi.mocked(etdApi.listAppraisals).mockImplementation(async () => serverAppraisals)
    vi.mocked(etdApi.getSummary).mockResolvedValue({
      per_domain: [],
      overall: {
        domains_completed: 1,
        domains_total: 9,
        evidence_strength_score: '12.50',
        average_certainty: 'very_low',
      },
    })
    vi.mocked(etdApi.upsertAppraisal).mockImplementation(async (_caseId, payload) => {
      const saved = { ...SAVED, narrative: payload.narrative ?? '' }
      serverAppraisals = [saved]
      return saved
    })
  })

  it('marks each domain as saved, unsaved or empty', async () => {
    renderTab()
    await loaded()
    expect(within(domainTab(DESIRED)).getByLabelText('Tersimpan')).toBeInTheDocument()
    expect(within(domainTab(UNDESIRED)).getByLabelText('Belum diisi')).toBeInTheDocument()
    expect(screen.getByText(/domain tersimpan/)).toHaveTextContent('Penilaian Anda: 1 / 2 domain tersimpan')

    await userEvent.type(narrativeField(), ' TES')
    expect(within(domainTab(DESIRED)).getByLabelText('Belum disimpan')).toBeInTheDocument()
    expect(within(activePanel()).getByText('Ada perubahan yang belum disimpan.')).toBeInTheDocument()
  })

  it('enables Save only for a change and can undo it', async () => {
    renderTab()
    await loaded()
    const save = (): HTMLElement =>
      within(activePanel()).getByRole('button', { name: 'Simpan Penilaian Saya' })
    expect(save()).toBeDisabled()

    await userEvent.type(narrativeField(), ' TES')
    expect(save()).toBeEnabled()

    await userEvent.click(within(activePanel()).getByRole('button', { name: 'Batalkan perubahan' }))
    expect(narrativeField()).toHaveValue('Manfaat moderat.')
    expect(save()).toBeDisabled()
    expect(within(domainTab(DESIRED)).getByLabelText('Tersimpan')).toBeInTheDocument()
  })

  it('asks before switching domain and can discard the change', async () => {
    renderTab()
    await loaded()
    await userEvent.type(narrativeField(), ' TES PERUBAHAN BELUM DISIMPAN')

    await userEvent.click(domainTab(UNDESIRED))
    expect(screen.getByText('Penilaian belum disimpan')).toBeInTheDocument()
    expect(domainTab(DESIRED)).toHaveAttribute('aria-selected', 'true')

    await userEvent.click(screen.getByRole('button', { name: 'Buang perubahan' }))
    expect(domainTab(UNDESIRED)).toHaveAttribute('aria-selected', 'true')

    await userEvent.click(domainTab(DESIRED))
    expect(narrativeField()).toHaveValue('Manfaat moderat.')
    expect(etdApi.upsertAppraisal).not.toHaveBeenCalled()
  })

  it('keeps the draft when the member chooses to stay', async () => {
    renderTab()
    await loaded()
    await userEvent.type(narrativeField(), ' TES')

    await userEvent.click(domainTab(UNDESIRED))
    await userEvent.click(screen.getByRole('button', { name: 'Tetap di sini' }))

    expect(domainTab(DESIRED)).toHaveAttribute('aria-selected', 'true')
    expect(narrativeField()).toHaveValue('Manfaat moderat. TES')
  })

  it('saves then moves on "Simpan lalu pindah", and the saved text stays', async () => {
    renderTab()
    await loaded()
    await userEvent.type(narrativeField(), ' revisi')

    await userEvent.click(domainTab(UNDESIRED))
    await userEvent.click(screen.getByRole('button', { name: 'Simpan lalu pindah' }))

    await waitFor(() => expect(domainTab(UNDESIRED)).toHaveAttribute('aria-selected', 'true'))
    expect(etdApi.upsertAppraisal).toHaveBeenCalledWith(CASE_ID, {
      domain_slug: 'desirable_effects',
      judgement: 0,
      certainty: 'very_low',
      narrative: 'Manfaat moderat. revisi',
      reference_ids: [],
    })

    await waitFor(() => expect(etdApi.listAppraisals).toHaveBeenCalledTimes(2))
    await userEvent.click(domainTab(DESIRED))
    expect(narrativeField()).toHaveValue('Manfaat moderat. revisi')
    expect(within(domainTab(DESIRED)).getByLabelText('Tersimpan')).toBeInTheDocument()
  })

  it('stays put with the draft when "Simpan lalu pindah" fails', async () => {
    vi.mocked(etdApi.upsertAppraisal).mockRejectedValueOnce(new Error('network'))
    renderTab()
    await loaded()
    await userEvent.type(narrativeField(), ' revisi')

    await userEvent.click(domainTab(UNDESIRED))
    await userEvent.click(screen.getByRole('button', { name: 'Simpan lalu pindah' }))

    await waitFor(() => expect(etdApi.upsertAppraisal).toHaveBeenCalled())
    expect(screen.getByText('Penilaian belum disimpan')).toBeInTheDocument()
    expect(domainTab(DESIRED)).toHaveAttribute('aria-selected', 'true')
    expect(narrativeField()).toHaveValue('Manfaat moderat. revisi')
  })

  it('switches freely when nothing is unsaved', async () => {
    renderTab()
    await loaded()
    await userEvent.click(domainTab(UNDESIRED))
    expect(screen.queryByText('Penilaian belum disimpan')).not.toBeInTheDocument()
    expect(domainTab(UNDESIRED)).toHaveAttribute('aria-selected', 'true')
  })

  it('stays read-only when the member’s saved appraisals fail to load', async () => {
    vi.mocked(etdApi.listAppraisals).mockRejectedValue(new Error('network'))
    renderTab()
    const note = 'Penilaian Anda gagal dimuat. Muat ulang halaman sebelum mengisi.'
    await waitFor(() => expect(within(activePanel()).getByText(note)).toBeInTheDocument())
    expect(within(activePanel()).queryByLabelText('Pertimbangan (narasi)')).not.toBeInTheDocument()
  })

  it('names the unsaved domain when leaving the page and arms the reload prompt', async () => {
    renderTabInApp()
    await loaded()
    await userEvent.type(narrativeField(), ' TES')

    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)

    await userEvent.click(screen.getByRole('link', { name: 'Beranda' }))
    expect(screen.getByText('Ada perubahan yang belum disimpan')).toBeInTheDocument()
    expect(screen.getByText('EtD: domain 2. Efek yang Diinginkan')).toBeInTheDocument()
  })
})
