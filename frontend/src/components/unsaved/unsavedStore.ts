import { createContext } from 'react'

export interface UnsavedStore {
  set: (id: string, label: string) => void
  remove: (id: string) => void
  clear: () => void
  isDirty: () => boolean
  getLabels: () => string[]
  subscribe: (listener: () => void) => () => void
}

// Navigation blockers read this synchronously, so it lives outside React state.
export function createUnsavedStore(): UnsavedStore {
  const entries = new Map<string, string>()
  const listeners = new Set<() => void>()
  let labels: string[] = []

  const emit = (): void => {
    labels = [...entries.values()]
    listeners.forEach((listener) => listener())
  }

  return {
    set: (id, label) => {
      if (entries.get(id) === label) return
      entries.set(id, label)
      emit()
    },
    remove: (id) => {
      if (entries.delete(id)) emit()
    },
    clear: () => {
      if (entries.size === 0) return
      entries.clear()
      emit()
    },
    isDirty: () => entries.size > 0,
    getLabels: () => labels,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export interface UnsavedChangesApi {
  store: UnsavedStore
  confirmLeave: () => Promise<boolean>
}

export const UnsavedChangesContext = createContext<UnsavedChangesApi | null>(null)
