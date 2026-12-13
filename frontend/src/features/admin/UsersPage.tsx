import AddIcon from '@mui/icons-material/Add';
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField,
  Typography,
} from '@mui/material';
import { DataGrid, type GridColDef, type GridPaginationModel } from '@mui/x-data-grid';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, unwrap, type Schemas } from '../../api/client';
import { ROLE_LABELS, fmtDateTime } from '../../lib/format';
import { problemMessage } from '../../lib/problem';
import { useNotifier } from '../../lib/notifier';
import { useLookups } from '../tickets/hooks';

type User = Schemas['User'];
type Role = Schemas['Role'];
const ROLES: Role[] = ['REQUESTER', 'ANALYST', 'TEAM_LEAD', 'ADMIN'];

function UserDialog({ user, onClose }: { user: User | 'new'; onClose: () => void }) {
  const qc = useQueryClient();
  const { notify } = useNotifier();
  const { data: lookups } = useLookups();
  const isNew = user === 'new';
  const [form, setForm] = useState({
    email: isNew ? '' : (user.email ?? ''),
    displayName: isNew ? '' : (user.displayName ?? ''),
    role: (isNew ? 'ANALYST' : user.role) as Role,
    teamId: isNew ? '' : (user.team?.id ?? ''),
    temporaryPassword: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (isNew) {
        unwrap(await api.POST('/admin/users', { body: { ...form, teamId: form.teamId || undefined } }));
        notify('User created. Share the temporary password securely.', 'success');
      } else {
        unwrap(
          await api.PATCH('/admin/users/{userId}', {
            params: { path: { userId: user.id! } },
            body: { displayName: form.displayName, role: form.role, teamId: form.teamId || null },
          }),
        );
        notify('User updated', 'success');
      }
      void qc.invalidateQueries({ queryKey: ['admin-users'] });
      onClose();
    } catch (e) {
      setError(problemMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{isNew ? 'Create user' : `Edit ${user.displayName}`}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="Email" value={form.email} onChange={set('email')} disabled={!isNew} />
          <TextField label="Display name" value={form.displayName} onChange={set('displayName')} />
          <TextField select label="Role" value={form.role} onChange={set('role')}>
            {ROLES.map((r) => <MenuItem key={r} value={r}>{ROLE_LABELS[r]}</MenuItem>)}
          </TextField>
          {form.role !== 'REQUESTER' && (
            <TextField select label="Team" value={form.teamId} onChange={set('teamId')} helperText={form.role === 'ADMIN' ? 'Optional for administrators' : 'Required'}>
              {form.role === 'ADMIN' && <MenuItem value="">No team</MenuItem>}
              {lookups?.teams.map((t) => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
            </TextField>
          )}
          {isNew && (
            <TextField
              label="Temporary password"
              type="text"
              autoComplete="off"
              value={form.temporaryPassword}
              onChange={set('temporaryPassword')}
              helperText="At least 10 characters with letters and numbers. The user must change it at first sign-in."
            />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={busy}>Save</Button>
      </DialogActions>
    </Dialog>
  );
}

function ResetDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const { notify, notifyError } = useNotifier();
  const [pw, setPw] = useState('');
  const reset = async () => {
    try {
      unwrap(await api.POST('/admin/users/{userId}/reset-password', { params: { path: { userId: user.id! } }, body: { temporaryPassword: pw } }));
      notify('Password reset; all sessions ended.', 'success');
      onClose();
    } catch (e) {
      notifyError(e);
    }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Reset password for {user.displayName}</DialogTitle>
      <DialogContent>
        <TextField sx={{ mt: 1 }} label="Temporary password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="off" />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={reset} disabled={pw.length < 10}>Reset</Button>
      </DialogActions>
    </Dialog>
  );
}

/** User administration (FR-031). */
export function UsersPage() {
  const qc = useQueryClient();
  const { notify, notifyError } = useNotifier();
  const [paging, setPaging] = useState<GridPaginationModel>({ page: 0, pageSize: 25 });
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const [resetting, setResetting] = useState<User | null>(null);

  const { data, isFetching } = useQuery({
    queryKey: ['admin-users', q, role, paging],
    placeholderData: keepPreviousData,
    queryFn: async () =>
      unwrap(await api.GET('/admin/users', {
        params: { query: { q: q || undefined, role: (role || undefined) as Role | undefined, page: paging.page + 1, pageSize: paging.pageSize } },
      })),
  });

  const setStatus = async (u: User, status: 'ACTIVE' | 'DEACTIVATED') => {
    try {
      unwrap(await api.PATCH('/admin/users/{userId}', { params: { path: { userId: u.id! } }, body: { status } }));
      notify(status === 'DEACTIVATED' ? `${u.displayName} deactivated; open tickets flagged for reassignment.` : `${u.displayName} reactivated.`, 'success');
      void qc.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (e) {
      notifyError(e);
    }
  };

  const columns: GridColDef<User>[] = [
    { field: 'displayName', headerName: 'Name', flex: 1, minWidth: 160 },
    { field: 'email', headerName: 'Email', flex: 1, minWidth: 200 },
    { field: 'role', headerName: 'Role', width: 140, valueFormatter: (v) => ROLE_LABELS[v as string] ?? v },
    { field: 'team', headerName: 'Team', width: 150, valueGetter: (_v, r) => r.team?.name ?? '—' },
    {
      field: 'status',
      headerName: 'Status',
      width: 170,
      renderCell: (p) => (
        <Chip size="small" label={p.row.status === 'PENDING_VERIFICATION' ? 'Unverified' : p.row.status === 'ACTIVE' ? 'Active' : 'Deactivated'} color={p.row.status === 'ACTIVE' ? 'success' : p.row.status === 'DEACTIVATED' ? 'default' : 'warning'} />
      ),
    },
    { field: 'lastLoginAt', headerName: 'Last sign-in', width: 170, valueFormatter: (v) => fmtDateTime(v as string) },
    {
      field: 'actions',
      headerName: '',
      width: 290,
      sortable: false,
      renderCell: (p) => (
        <Stack direction="row" spacing={0.5} sx={{ height: '100%', alignItems: 'center' }}>
          <Button size="small" onClick={() => setEditing(p.row)}>Edit</Button>
          <Button size="small" onClick={() => setResetting(p.row)}>Reset password</Button>
          {p.row.status === 'DEACTIVATED' ? (
            <Button size="small" onClick={() => setStatus(p.row, 'ACTIVE')}>Reactivate</Button>
          ) : (
            <Button size="small" color="error" onClick={() => setStatus(p.row, 'DEACTIVATED')}>Deactivate</Button>
          )}
        </Stack>
      ),
    },
  ];

  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="h5" component="h1">Users</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing('new')}>Create user</Button>
      </Stack>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <TextField label="Search name or email" value={q} onChange={(e) => { setQ(e.target.value); setPaging((p) => ({ ...p, page: 0 })); }} />
        <TextField select label="Role" value={role} onChange={(e) => setRole(e.target.value)} sx={{ maxWidth: 220 }}>
          <MenuItem value="">All roles</MenuItem>
          {ROLES.map((r) => <MenuItem key={r} value={r}>{ROLE_LABELS[r]}</MenuItem>)}
        </TextField>
      </Stack>
      <Box sx={{ height: 620, bgcolor: 'background.paper' }}>
        <DataGrid
          rows={data?.items ?? []}
          columns={columns}
          getRowId={(r) => r.id!}
          rowCount={data?.total ?? 0}
          loading={isFetching}
          paginationMode="server"
          paginationModel={paging}
          onPaginationModelChange={setPaging}
          pageSizeOptions={[25, 50, 100]}
          disableColumnMenu
          disableRowSelectionOnClick
        />
      </Box>
      {editing && <UserDialog user={editing} onClose={() => setEditing(null)} />}
      {resetting && <ResetDialog user={resetting} onClose={() => setResetting(null)} />}
    </Stack>
  );
}
