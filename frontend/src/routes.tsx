import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { FullPageSpinner, RequireAuth, RequireRole } from './auth/RequireRole';
import { useAuth } from './auth/AuthProvider';

type Role = 'REQUESTER' | 'ANALYST' | 'TEAM_LEAD' | 'ADMIN';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PageModule = Record<string, ComponentType<any> | unknown>;

function lazyPage(loader: () => Promise<PageModule>, name: string) {
  const C = lazy(async () => ({ default: (await loader())[name] as ComponentType }));
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <C />
    </Suspense>
  );
}

const roles = (r: Role[], el: ReactNode) => <RequireRole roles={r}>{el}</RequireRole>;
const STAFF: Role[] = ['ANALYST', 'TEAM_LEAD', 'ADMIN'];
const LEADS: Role[] = ['TEAM_LEAD', 'ADMIN'];
const ADMIN: Role[] = ['ADMIN'];

function HomeRedirect() {
  const { user } = useAuth();
  if (user?.role === 'ANALYST' || user?.role === 'TEAM_LEAD') return <Navigate to="/home" replace />;
  if (user?.role === 'ADMIN') return <Navigate to="/queue" replace />;
  return <Navigate to="/tickets" replace />;
}

const auth = () => import('./auth/pages');
const tickets = () => import('./features/tickets');

export const router = createBrowserRouter([
  { path: '/login', element: lazyPage(auth, 'LoginPage') },
  { path: '/register', element: lazyPage(auth, 'RegisterPage') },
  { path: '/verify-email', element: lazyPage(auth, 'VerifyEmailPage') },
  { path: '/forgot-password', element: lazyPage(auth, 'ForgotPasswordPage') },
  { path: '/reset-password', element: lazyPage(auth, 'ResetPasswordPage') },
  {
    path: '/change-password',
    element: <RequireAuth>{lazyPage(auth, 'ChangePasswordPage')}</RequireAuth>,
  },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <HomeRedirect /> },
      { path: 'tickets', element: lazyPage(tickets, 'TicketListPage') },
      { path: 'tickets/new', element: lazyPage(tickets, 'CreateTicketPage') },
      { path: 'tickets/:id', element: lazyPage(tickets, 'TicketDetailPage') },
      { path: 'profile', element: lazyPage(() => import('./features/profile/ProfilePage'), 'ProfilePage') },
      ...extraRoutes(),
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);

/** Routes added by later stories (queue, dashboards, admin). */
function extraRoutes() {
  return [
    { path: 'queue', element: roles(STAFF, lazyPage(() => import('./features/queue/QueuePage'), 'QueuePage')) },
    { path: 'home', element: roles(STAFF, lazyPage(() => import('./features/dashboards/PersonalSummary'), 'HomePage')) },
    {
      path: 'dashboards/:report',
      element: roles(LEADS, lazyPage(() => import('./features/dashboards/DashboardsPage'), 'DashboardsPage')),
    },
    { path: 'admin/users', element: roles(ADMIN, lazyPage(() => import('./features/admin/UsersPage'), 'UsersPage')) },
    { path: 'admin/teams', element: roles(ADMIN, lazyPage(() => import('./features/admin/TeamsPage'), 'TeamsPage')) },
    {
      path: 'admin/categories',
      element: roles(ADMIN, lazyPage(() => import('./features/admin/CategoriesPage'), 'CategoriesPage')),
    },
    {
      path: 'admin/sla-policies',
      element: roles(ADMIN, lazyPage(() => import('./features/admin/SlaPoliciesPage'), 'SlaPoliciesPage')),
    },
    {
      path: 'admin/settings',
      element: roles(ADMIN, lazyPage(() => import('./features/admin/SettingsPage'), 'SettingsPage')),
    },
    {
      path: 'admin/email-log',
      element: roles(ADMIN, lazyPage(() => import('./features/admin/EmailLogPage'), 'EmailLogPage')),
    },
    { path: 'admin/audit', element: roles(ADMIN, lazyPage(() => import('./features/admin/AuditLogPage'), 'AuditLogPage')) },
  ];
}
