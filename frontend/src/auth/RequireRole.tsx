import { Box, CircularProgress, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthProvider';

type Role = 'REQUESTER' | 'ANALYST' | 'TEAM_LEAD' | 'ADMIN';

export function FullPageSpinner() {
  return (
    <Box sx={{ display: 'grid', placeItems: 'center', minHeight: '60vh' }}>
      <CircularProgress />
    </Box>
  );
}

/** Redirects anonymous users to login and enforces forced password change (FR-006). */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const loc = useLocation();
  if (status === 'loading') return <FullPageSpinner />;
  if (status === 'anonymous' || !user) {
    return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  }
  if (user.mustChangePassword && loc.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  return <>{children}</>;
}

/** Renders children only for allowed roles (UI convenience; the API enforces access). */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role as Role)) {
    return (
      <Box sx={{ p: 4 }}>
        <Typography variant="h6">Access denied</Typography>
        <Typography color="text.secondary">Your role does not have access to this page.</Typography>
      </Box>
    );
  }
  return <>{children}</>;
}

export const isStaffRole = (role?: string) => !!role && role !== 'REQUESTER';
