import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { notifications } from '@mantine/notifications'

import { upsertAppraisal } from '../api/etd'
import {
  domainStatus,
  draftFromAppraisal,
  isSameDraft,
  type AppraisalDraft,
  type DomainStatus,
} from './drafts'
import type { DomainSlug, EtDAppraisal, EtDDomain } from './types'

type Drafts = Partial<Record<DomainSlug, AppraisalDraft>>

interface SaveVariables {
  domain: EtDDomain
  draft: AppraisalDraft
}

export interface EtDDrafts {
  draftFor: (slug: DomainSlug) => AppraisalDraft
  statusFor: (slug: DomainSlug) => DomainStatus
  update: (slug: DomainSlug, patch: Partial<AppraisalDraft>) => void
  discard: (slug: DomainSlug) => void
  save: (domain: EtDDomain, onSaved?: () => void) => void
  savingSlug: DomainSlug | undefined
}

/**
 * Unsaved EtD input per domain. A domain without a draft shows the member's
 * saved appraisal, so a refetch can never overwrite what is being typed.
 */
export function useEtDDrafts(
  caseId: string,
  mine: Partial<Record<DomainSlug, EtDAppraisal>>,
): EtDDrafts {
  const queryClient = useQueryClient()
  const [drafts, setDrafts] = useState<Drafts>({})

  const draftFor = (slug: DomainSlug): AppraisalDraft =>
    drafts[slug] ?? draftFromAppraisal(mine[slug])

  const removeDraft = (slug: DomainSlug, onlyIf?: AppraisalDraft): void => {
    setDrafts((prev) => {
      const current = prev[slug]
      if (!current || (onlyIf && !isSameDraft(current, onlyIf))) return prev
      const next = { ...prev }
      delete next[slug]
      return next
    })
  }

  const mutation = useMutation({
    mutationFn: ({ domain, draft }: SaveVariables) => {
      if (draft.judgement === null || draft.certainty === null) {
        return Promise.reject(new Error('Penilaian belum dipilih.'))
      }
      return upsertAppraisal(caseId, {
        domain_slug: domain.slug,
        judgement: draft.judgement,
        certainty: draft.certainty,
        narrative: draft.narrative,
        reference_ids: draft.refIds.map(Number),
      })
    },
    onSuccess: (saved, { domain, draft }) => {
      queryClient.setQueryData<EtDAppraisal[]>(['etd', caseId, 'appraisals'], (old = []) => [
        ...old.filter(
          (a) => !(a.domain_slug === saved.domain_slug && a.member.id === saved.member.id),
        ),
        saved,
      ])
      // Keep anything typed while the request was in flight.
      removeDraft(domain.slug, draft)
      void queryClient.invalidateQueries({ queryKey: ['etd', caseId, 'appraisals'] })
      void queryClient.invalidateQueries({ queryKey: ['etd', caseId, 'summary'] })
      notifications.show({
        color: 'teal',
        message: `Penilaian Anda untuk domain "${domain.display_name_id}" disimpan.`,
      })
    },
    onError: () => {
      notifications.show({ color: 'red', message: 'Gagal menyimpan penilaian.' })
    },
  })

  return {
    draftFor,
    statusFor: (slug) => domainStatus(drafts[slug], mine[slug]),
    update: (slug, patch) =>
      setDrafts((prev) => ({
        ...prev,
        [slug]: { ...(prev[slug] ?? draftFromAppraisal(mine[slug])), ...patch },
      })),
    discard: (slug) => removeDraft(slug),
    save: (domain, onSaved) =>
      mutation.mutate({ domain, draft: draftFor(domain.slug) }, { onSuccess: () => onSaved?.() }),
    savingSlug: mutation.isPending ? mutation.variables?.domain.slug : undefined,
  }
}
