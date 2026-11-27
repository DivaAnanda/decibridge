import { Routes, Route, Link, useNavigate } from 'react-router-dom'
import {
  Anchor,
  AppShell,
  Avatar,
  Badge,
  Burger,
  Group,
  Menu,
  NavLink,
  Stack,
  Text,
  Title,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import {
  IconLogout,
  IconUser,
  IconKey,
  IconHome,
  IconFolders,
  IconActivity,
  IconUsersGroup,
} from '@tabler/icons-react'

import { useConfirmLeave } from './components/unsaved/useUnsavedChanges'
import { LoginPage } from './pages/LoginPage'
import { LandingPage } from './pages/LandingPage'
import { DashboardPage } from './pages/DashboardPage'
import { CasesPage } from './pages/CasesPage'
import { AdminUsersPage } from './pages/AdminUsersPage'
import { ChangePasswordPage } from './pages/ChangePasswordPage'
import { CaseDetailPage } from './pages/CaseDetailPage'
import { CaseCreatePage } from './pages/CaseCreatePage'
import { CHANGE_PASSWORD_PATH, ProtectedRoute } from './auth/ProtectedRoute'
import { useAuth } from './auth/useAuth'

function NotFoundPage() {
  return (
    <Stack gap="md">
      <Title order={3}>404 — Halaman tidak ditemukan</Title>
      <Anchor component={Link} to="/dashboard">
        Kembali ke beranda
      </Anchor>
    </Stack>
  )
}

function UserMenu() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const confirmLeave = useConfirmLeave()

  if (!user) return null

  const initial = (user.full_name || user.email).slice(0, 1).toUpperCase()

  return (
    <Menu position="bottom-end" withinPortal shadow="md">
      <Menu.Target>
        <UnstyledButton>
          <Group gap="xs">
            <Avatar radius="xl" size={32} color="blue">
              {initial}
            </Avatar>
            <Text size="sm" visibleFrom="sm">
              {user.full_name || user.email}
            </Text>
          </Group>
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{user.email}</Menu.Label>
        <Menu.Item leftSection={<IconUser size={14} />} disabled>
          Profil (segera)
        </Menu.Item>
        <Menu.Item
          leftSection={<IconKey size={14} />}
          onClick={() => navigate(CHANGE_PASSWORD_PATH)}
        >
          Ganti kata sandi
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item
          color="red"
          leftSection={<IconLogout size={14} />}
          onClick={async () => {
            if (!(await confirmLeave())) return
            try {
              await logout()
            } finally {
              navigate('/login', { replace: true })
            }
          }}
        >
          Keluar
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  )
}

function AppLayout({ children }: { children: React.ReactNode }) {
  const [opened, { toggle, close }] = useDisclosure()
  const { hasRole } = useAuth()

  return (
    <AppShell
      header={{ height: 60 }}
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group>
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" />
            <Title order={4}>DeciBridge</Title>
          </Group>
          <Group>
            <Tooltip
              label={`Build ${__BUILD_COMMIT__} - ${new Date(__BUILD_TIME__).toLocaleString('id-ID')}`}
            >
              <Badge variant="light" style={{ cursor: 'help' }}>
                v1.0.0 - {__BUILD_COMMIT__}
              </Badge>
            </Tooltip>
            <UserMenu />
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="md">
        <Stack gap={4}>
          <NavLink
            component={Link}
            to="/dashboard"
            label="Beranda"
            leftSection={<IconHome size={16} />}
            onClick={close}
          />
          <NavLink
            component={Link}
            to="/cases"
            label="Kasus"
            leftSection={<IconFolders size={16} />}
            onClick={close}
          />
          {hasRole('admin_it') && (
            <NavLink
              component={Link}
              to="/administrasi/pengguna"
              label="Administrasi Pengguna"
              leftSection={<IconUsersGroup size={16} />}
              onClick={close}
            />
          )}
          <NavLink
            component={Link}
            to="/"
            label="Lihat Landing Page"
            leftSection={<IconActivity size={16} />}
            onClick={close}
          />
        </Stack>
      </AppShell.Navbar>

      <AppShell.Main>{children}</AppShell.Main>
    </AppShell>
  )
}

export default function App() {
  return (
    <Routes>
      {/* Public routes — no AppLayout, no auth */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />

      {/* Protected app — wrapped in AppLayout + auth gate */}
      <Route
        path="/*"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Routes>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/cases" element={<CasesPage />} />
                <Route path="/cases/new" element={<CaseCreatePage />} />
                <Route path="/cases/:caseId" element={<CaseDetailPage />} />
                <Route path="/administrasi/pengguna" element={<AdminUsersPage />} />
                <Route path={CHANGE_PASSWORD_PATH} element={<ChangePasswordPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </AppLayout>
          </ProtectedRoute>
        }
      />
    </Routes>
  )
}
