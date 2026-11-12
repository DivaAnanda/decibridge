import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MantineProvider } from '@mantine/core'
import {
  createMemoryRouter,
  Link,
  Route,
  RouterProvider,
  Routes,
  useNavigate,
} from 'react-router-dom'

import { UnsavedChangesProvider } from './UnsavedChangesProvider'
import { useConfirmLeave, useUnsavedChanges } from './useUnsavedChanges'

function FormPage(): JSX.Element {
  const [dirty, setDirty] = useState(false)
  const [result, setResult] = useState('')
  const markSaved = useUnsavedChanges(dirty, 'Formulir A belum disimpan')
  const confirmLeave = useConfirmLeave()
  const navigate = useNavigate()
  return (
    <div>
      <h1>Halaman A</h1>
      <button onClick={() => setDirty(true)}>Ubah isian</button>
      <button onClick={() => setDirty(false)}>Simpan</button>
      <button
        onClick={() => {
          markSaved()
          navigate('/b')
        }}
      >
        Simpan lalu ke B
      </button>
      <button
        onClick={() =>
          void Promise.all([confirmLeave(), confirmLeave()]).then((r) => setResult(r.join(',')))
        }
      >
        Tanya dua kali
      </button>
      <button onClick={() => void confirmLeave().then((ok) => setResult(ok ? 'pindah' : 'tetap'))}>
        Ganti tab
      </button>
      <p>hasil: {result}</p>
      <Link to="/b">Ke halaman B</Link>
    </div>
  )
}

function renderWithRouter(): void {
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <UnsavedChangesProvider>
            <Routes>
              <Route path="/a" element={<FormPage />} />
              <Route path="/b" element={<h1>Halaman B</h1>} />
            </Routes>
          </UnsavedChangesProvider>
        ),
      },
    ],
    { initialEntries: ['/a'] },
  )
  render(
    <MantineProvider env="test">
      <RouterProvider router={router} />
    </MantineProvider>,
  )
}

function fireBeforeUnload(): boolean {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

describe('UnsavedChangesProvider', () => {
  it('lets navigation through when nothing is unsaved', async () => {
    renderWithRouter()
    await userEvent.click(screen.getByRole('link', { name: 'Ke halaman B' }))
    expect(screen.getByRole('heading', { name: 'Halaman B' })).toBeInTheDocument()
  })

  it('asks before leaving a page with unsaved changes', async () => {
    renderWithRouter()
    await userEvent.click(screen.getByRole('button', { name: 'Ubah isian' }))
    await userEvent.click(screen.getByRole('link', { name: 'Ke halaman B' }))

    expect(screen.getByText('Ada perubahan yang belum disimpan')).toBeInTheDocument()
    expect(screen.getByText('Formulir A belum disimpan')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Tetap di sini' }))
    expect(screen.getByRole('heading', { name: 'Halaman A' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('link', { name: 'Ke halaman B' }))
    await userEvent.click(screen.getByRole('button', { name: 'Buang perubahan' }))
    expect(screen.getByRole('heading', { name: 'Halaman B' })).toBeInTheDocument()
  })

  it('arms the browser reload/close prompt only while something is unsaved', async () => {
    renderWithRouter()
    expect(fireBeforeUnload()).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: 'Ubah isian' }))
    expect(fireBeforeUnload()).toBe(true)
  })

  it('lets the blocked navigation through once the work is saved', async () => {
    renderWithRouter()
    await userEvent.click(screen.getByRole('button', { name: 'Ubah isian' }))
    await userEvent.click(screen.getByRole('link', { name: 'Ke halaman B' }))
    expect(screen.getByText('Ada perubahan yang belum disimpan')).toBeInTheDocument()

    // A save in flight finishing while the dialog is open.
    fireEvent.click(screen.getByText('Simpan'))
    expect(await screen.findByRole('heading', { name: 'Halaman B' })).toBeInTheDocument()
  })

  it('does not block a navigation that follows markSaved()', async () => {
    renderWithRouter()
    await userEvent.click(screen.getByRole('button', { name: 'Ubah isian' }))
    await userEvent.click(screen.getByRole('button', { name: 'Simpan lalu ke B' }))
    expect(screen.getByRole('heading', { name: 'Halaman B' })).toBeInTheDocument()
    expect(screen.queryByText('Ada perubahan yang belum disimpan')).not.toBeInTheDocument()
  })

  it('answers overlapping confirmations with one dialog', async () => {
    renderWithRouter()
    await userEvent.click(screen.getByRole('button', { name: 'Ubah isian' }))
    await userEvent.click(screen.getByRole('button', { name: 'Tanya dua kali' }))
    await userEvent.click(screen.getByRole('button', { name: 'Tetap di sini' }))
    expect(await screen.findByText('hasil: false,false')).toBeInTheDocument()
  })

  it('confirms in-page switches such as case tabs', async () => {
    renderWithRouter()
    await userEvent.click(screen.getByRole('button', { name: 'Ganti tab' }))
    expect(await screen.findByText('hasil: pindah')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Ubah isian' }))
    await userEvent.click(screen.getByRole('button', { name: 'Ganti tab' }))
    await userEvent.click(screen.getByRole('button', { name: 'Tetap di sini' }))
    expect(await screen.findByText('hasil: tetap')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Ganti tab' }))
    await userEvent.click(screen.getByRole('button', { name: 'Buang perubahan' }))
    expect(await screen.findByText('hasil: pindah')).toBeInTheDocument()
  })
})
