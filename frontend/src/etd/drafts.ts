import type { Certainty, EtDAppraisal, Judgement } from './types'

/** What a member is typing for one domain, before it is saved. */
export interface AppraisalDraft {
  judgement: Judgement | null
  certainty: Certainty | null
  narrative: string
  refIds: string[]
}

export type DomainStatus = 'saved' | 'unsaved' | 'empty'

// Round 3: an unappraised domain starts blank, never at a default judgement.
export const EMPTY_DRAFT: AppraisalDraft = {
  judgement: null,
  certainty: null,
  narrative: '',
  refIds: [],
}

export function draftFromAppraisal(appraisal: EtDAppraisal | undefined): AppraisalDraft {
  if (!appraisal) return EMPTY_DRAFT
  return {
    judgement: appraisal.judgement,
    certainty: appraisal.certainty,
    narrative: appraisal.narrative,
    refIds: appraisal.references.map((r) => String(r.id)),
  }
}

export function isSameDraft(a: AppraisalDraft, b: AppraisalDraft): boolean {
  if (a.judgement !== b.judgement || a.certainty !== b.certainty) return false
  if (a.narrative !== b.narrative) return false
  if (a.refIds.length !== b.refIds.length) return false
  const sortedB = [...b.refIds].sort()
  return [...a.refIds].sort().every((id, i) => id === sortedB[i])
}

/** A draft identical to the saved appraisal is not a change. */
export function isDraftDirty(
  draft: AppraisalDraft | undefined,
  saved: EtDAppraisal | undefined,
): boolean {
  return draft !== undefined && !isSameDraft(draft, draftFromAppraisal(saved))
}

export function domainStatus(
  draft: AppraisalDraft | undefined,
  saved: EtDAppraisal | undefined,
): DomainStatus {
  if (isDraftDirty(draft, saved)) return 'unsaved'
  return saved ? 'saved' : 'empty'
}

export interface DraftValidity {
  isAppraised: boolean
  isJustified: boolean
  canSave: boolean
}

// The backend requires a citation or a written rationale, so surface that
// before the member meets it as a 400.
export function draftValidity(draft: AppraisalDraft): DraftValidity {
  const isAppraised = draft.judgement !== null && draft.certainty !== null
  const isJustified = draft.refIds.length > 0 || draft.narrative.trim().length > 0
  return { isAppraised, isJustified, canSave: isAppraised && isJustified }
}
