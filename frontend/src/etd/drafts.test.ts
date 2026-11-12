import { describe, expect, it } from 'vitest'

import {
  domainStatus,
  draftFromAppraisal,
  draftValidity,
  EMPTY_DRAFT,
  isDraftDirty,
  type AppraisalDraft,
} from './drafts'
import type { EtDAppraisal } from './types'

function appraisal(overrides: Partial<EtDAppraisal> = {}): EtDAppraisal {
  return {
    id: 1,
    case: 1,
    domain: 2,
    domain_slug: 'desirable_effects',
    member: { id: 7 } as EtDAppraisal['member'],
    judgement: 0,
    judgement_label: 'Tidak',
    certainty: 'very_low',
    certainty_label: 'Sangat rendah',
    narrative: 'Manfaat moderat.',
    references: [{ id: 3 }, { id: 5 }] as EtDAppraisal['references'],
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

describe('EtD drafts', () => {
  it('starts an unappraised domain blank, not at a default judgement', () => {
    expect(draftFromAppraisal(undefined)).toEqual(EMPTY_DRAFT)
  })

  it('is not dirty without a draft or when the draft equals the saved appraisal', () => {
    const saved = appraisal()
    expect(isDraftDirty(undefined, saved)).toBe(false)
    expect(isDraftDirty({ ...draftFromAppraisal(saved), refIds: ['5', '3'] }, saved)).toBe(false)
  })

  it('is dirty when any field differs from the saved appraisal', () => {
    const saved = appraisal()
    const base = draftFromAppraisal(saved)
    const changes: Partial<AppraisalDraft>[] = [
      { judgement: 75 },
      { certainty: 'low' },
      { narrative: 'Manfaat moderat. TES PERUBAHAN' },
      { narrative: 'Manfaat moderat. ' },
      { refIds: ['3'] },
    ]
    for (const change of changes) {
      expect(isDraftDirty({ ...base, ...change }, saved)).toBe(true)
    }
  })

  it('reports saved, unsaved and empty status per domain', () => {
    const saved = appraisal()
    expect(domainStatus(undefined, saved)).toBe('saved')
    expect(domainStatus({ ...draftFromAppraisal(saved), judgement: 75 }, saved)).toBe('unsaved')
    expect(domainStatus(undefined, undefined)).toBe('empty')
    expect(domainStatus({ ...EMPTY_DRAFT, judgement: 50 }, undefined)).toBe('unsaved')
  })

  it('needs a judgement, a certainty and a justification before saving', () => {
    expect(draftValidity(EMPTY_DRAFT).canSave).toBe(false)
    const appraised: AppraisalDraft = { ...EMPTY_DRAFT, judgement: 50, certainty: 'low' }
    expect(draftValidity(appraised)).toEqual({ isAppraised: true, isJustified: false, canSave: false })
    expect(draftValidity({ ...appraised, narrative: '  ' }).canSave).toBe(false)
    expect(draftValidity({ ...appraised, narrative: 'alasan' }).canSave).toBe(true)
    expect(draftValidity({ ...appraised, refIds: ['1'] }).canSave).toBe(true)
  })
})
