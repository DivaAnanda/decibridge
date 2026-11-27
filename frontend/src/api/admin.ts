import { apiClient } from './client'
import type {
  AdminUser,
  AdminUserCreate,
  AdminUserUpdate,
  CreatedUser,
  ImportPreview,
  LoginHistoryEntry,
} from '../admin/types'

export async function listUsers(params?: {
  search?: string
  is_active?: 'true' | 'false'
}): Promise<AdminUser[]> {
  const { data } = await apiClient.get<AdminUser[]>('/admin/users/', { params })
  return data
}

export async function updateUser(
  userId: number,
  payload: AdminUserUpdate,
): Promise<AdminUser> {
  const { data } = await apiClient.patch<AdminUser>(`/admin/users/${userId}/`, payload)
  return data
}

export async function forcePasswordReset(userId: number): Promise<AdminUser> {
  const { data } = await apiClient.post<AdminUser>(
    `/admin/users/${userId}/force-password-reset/`,
  )
  return data
}

export async function listLoginHistory(params?: {
  only_failed?: 'true'
  user_id?: number
}): Promise<LoginHistoryEntry[]> {
  const { data } = await apiClient.get<LoginHistoryEntry[]>('/admin/login-history/', {
    params,
  })
  return data
}

export async function createUser(payload: AdminUserCreate): Promise<CreatedUser> {
  const { data } = await apiClient.post<CreatedUser>('/admin/users/', payload)
  return data
}

// The client defaults to JSON, which would make axios serialise the FormData.
const MULTIPART = { headers: { 'Content-Type': 'multipart/form-data' } }

function importForm(file: File, commit: boolean): FormData {
  const form = new FormData()
  form.append('file', file)
  form.append('commit', commit ? 'true' : 'false')
  return form
}

export async function previewUserImport(file: File): Promise<ImportPreview> {
  const { data } = await apiClient.post<ImportPreview>(
    '/admin/users/import/',
    importForm(file, false),
    MULTIPART,
  )
  return data
}

export async function commitUserImport(file: File): Promise<CreatedUser[]> {
  const { data } = await apiClient.post<{ created: CreatedUser[] }>(
    '/admin/users/import/',
    importForm(file, true),
    MULTIPART,
  )
  return data.created
}

export async function downloadUserImportTemplate(): Promise<Blob> {
  const { data } = await apiClient.get<Blob>('/admin/users/import/template/', {
    responseType: 'blob',
  })
  return data
}

export async function issueTemporaryPassword(userId: number): Promise<CreatedUser> {
  const { data } = await apiClient.post<CreatedUser>(`/admin/users/${userId}/temporary-password/`)
  return data
}
