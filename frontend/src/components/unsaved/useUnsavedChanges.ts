import { useCallback, useContext, useEffect, useId } from 'react'

import { UnsavedChangesContext } from './unsavedStore'

const alwaysLeave = (): Promise<boolean> => Promise.resolve(true)

/**
 * Registers `label` as unsaved work while `isDirty` is true. The returned
 * function clears it at once, for code that saves and then navigates away in
 * the same handler.
 */
export function useUnsavedChanges(isDirty: boolean, label: string): () => void {
  const api = useContext(UnsavedChangesContext)
  const id = useId()

  useEffect(() => {
    if (!api || !isDirty) return
    api.store.set(id, label)
    return () => api.store.remove(id)
  }, [api, id, isDirty, label])

  return useCallback(() => api?.store.remove(id), [api, id])
}

/** Resolves true when nothing is unsaved or the user chose to discard it. */
export function useConfirmLeave(): () => Promise<boolean> {
  const api = useContext(UnsavedChangesContext)
  return api?.confirmLeave ?? alwaysLeave
}
