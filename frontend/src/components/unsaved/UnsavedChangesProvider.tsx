import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { useBlocker } from 'react-router-dom'
import { Button, Group, List, Modal, Stack, Text } from '@mantine/core'
import { IconAlertTriangle } from '@tabler/icons-react'

import { createUnsavedStore, UnsavedChangesContext, type UnsavedChangesApi } from './unsavedStore'

interface PendingConfirm {
  promise: Promise<boolean>
  resolve: (leave: boolean) => void
}

/**
 * Warns before unsaved work is lost: in-app navigation and case-tab switches
 * get a confirmation dialog, reload/close gets the browser's own prompt.
 * Must sit inside a data router (createBrowserRouter) for useBlocker.
 */
export function UnsavedChangesProvider({ children }: { children: ReactNode }): JSX.Element {
  const [store] = useState(createUnsavedStore)
  const labels = useSyncExternalStore(store.subscribe, store.getLabels)
  const pending = useRef<PendingConfirm | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const lastLabels = useRef<string[]>([])
  if (labels.length > 0) lastLabels.current = labels

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      store.isDirty() && currentLocation.pathname !== nextLocation.pathname,
  )

  const settle = useCallback((leave: boolean): void => {
    pending.current?.resolve(leave)
    pending.current = null
    setConfirmOpen(false)
  }, [])

  // A save that lands while the dialog is open leaves nothing to warn about.
  useEffect(() => {
    if (labels.length > 0) return
    if (blocker.state === 'blocked') blocker.proceed()
    if (pending.current) settle(true)
  }, [labels.length, blocker, settle])

  useEffect(() => {
    if (labels.length === 0) return
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [labels.length])

  const confirmLeave = useCallback((): Promise<boolean> => {
    if (!store.isDirty()) return Promise.resolve(true)
    if (!pending.current) {
      let resolve: (leave: boolean) => void = () => undefined
      const promise = new Promise<boolean>((r) => {
        resolve = r
      })
      pending.current = { promise, resolve }
      setConfirmOpen(true)
    }
    return pending.current.promise
  }, [store])

  const api = useMemo<UnsavedChangesApi>(() => ({ store, confirmLeave }), [store, confirmLeave])

  const stay = (): void => {
    if (blocker.state === 'blocked') blocker.reset()
    settle(false)
  }

  // Callers that get `true` remove the dirty UI (unmount or navigate away).
  const leave = (): void => {
    store.clear()
    if (blocker.state === 'blocked') blocker.proceed()
    settle(true)
  }

  return (
    <UnsavedChangesContext.Provider value={api}>
      {children}
      <Modal
        opened={blocker.state === 'blocked' || confirmOpen}
        onClose={stay}
        title={
          <Group gap="xs">
            <IconAlertTriangle size={18} color="var(--mantine-color-orange-6)" />
            <Text fw={600}>Ada perubahan yang belum disimpan</Text>
          </Group>
        }
        centered
      >
        <Stack gap="sm">
          <Text size="sm">Perubahan berikut akan hilang jika Anda pindah sekarang:</Text>
          <List size="sm" withPadding>
            {lastLabels.current.map((label) => (
              <List.Item key={label}>{label}</List.Item>
            ))}
          </List>
          <Text size="sm" c="dimmed">
            Pilih "Tetap di sini", lalu tekan tombol Simpan pada bagian tersebut.
          </Text>
          <Group justify="flex-end" mt="xs">
            <Button variant="light" color="red" onClick={leave}>
              Buang perubahan
            </Button>
            <Button onClick={stay} data-autofocus>
              Tetap di sini
            </Button>
          </Group>
        </Stack>
      </Modal>
    </UnsavedChangesContext.Provider>
  )
}
