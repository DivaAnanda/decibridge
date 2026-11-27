import { Navigate, useLocation } from 'react-router-dom'
import { Center, Loader } from '@mantine/core'
import type { ReactNode } from 'react'

import { useAuth } from './useAuth'
import type { RoleSlug } from './types'

interface Props {
  children: ReactNode
  roles?: RoleSlug[]
}

export const CHANGE_PASSWORD_PATH = '/ganti-kata-sandi'

export function ProtectedRoute({ children, roles }: Props) {
  const { user, isAuthenticated, isLoading, hasRole } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <Center h="60vh">
        <Loader />
      </Center>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  // New accounts and forced resets: the server refuses everything else anyway.
  if (user?.must_change_password && location.pathname !== CHANGE_PASSWORD_PATH) {
    return <Navigate to={CHANGE_PASSWORD_PATH} replace />
  }

  if (roles && roles.length > 0 && !hasRole(...roles)) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}
