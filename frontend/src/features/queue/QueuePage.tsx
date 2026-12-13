import { Box, Chip, MenuItem, Paper, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { DataGrid, type GridColDef, type GridPaginationModel } from '@mui/x-data-grid';
import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, unwrap, type Schemas } from '../../api/client';
import type { paths } from '../../api/schema';
import { useAuth } from '../../auth/AuthProvider';
import { SlaBadge } from '../../components/SlaBadge';
import { fmtDateTime } from '../../lib/format';
import { PriorityChip, StatusChip } from '../tickets/StatusChip';

type Query = NonNullable<paths['/tickets']['get']['parameters']['query']>;
type TabKey = 'mine' | 'team' | 'unassigned' | 'reassign';
const OPEN: Schemas['TicketStatus'][] = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_USER'];

/** Staff work queues (US2): My Queue, Team Queue, Unassigned, Needs reassignment (TL/ADM). */
export function QueuePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as TabKey) ?? 'mine';
  const sort = (params.get('sort') ?? 'priority') as 'priority' | 'resolutionDueAt' | '-createdAt';
  const [paging, setPaging] = useState<GridPaginationModel>({ page: 0, pageSize: 25 });
  const leadOrAdmin = user?.role === 'TEAM_LEAD' || user?.role === 'ADMIN';

  const queryFor = (k: TabKey): Query => {
    switch (k) {
      case 'mine':
        return { assigneeId: 'me', status: OPEN };
      case 'team':
        // Work in progress only — unassigned tickets live in the Unassigned tab.
        return { assigneeId: 'assigned', status: OPEN, teamId: user?.role === 'ADMIN' ? undefined : (user?.team?.id ?? undefined) };
      case 'unassigned':
        return { assigneeId: 'unassigned', status: ['NEW'] };
      case 'reassign':
        return { needsReassignment: true, status: OPEN };
    }
  };

  const { data, isFetching } = useQuery({
    queryKey: ['tickets', 'queue', tab, sort, paging],
    placeholderData: keepPreviousData,
    queryFn: async () =>
      unwrap(
        await api.GET('/tickets', {
          params: { query: { ...queryFor(tab), sort, page: paging.page + 1, pageSize: paging.pageSize } },
        }),
      ),
  });

  const tabs: TabKey[] = leadOrAdmin ? ['mine', 'team', 'unassigned', 'reassign'] : ['mine', 'team', 'unassigned'];
  // One count per tab, using the same filter as the tab's list so the numbers always match.
  const counts = useQueries({
    queries: tabs.map((k) => ({
      queryKey: ['tickets', 'queue', 'count', k],
      refetchInterval: 60_000,
      queryFn: async () =>
        unwrap(await api.GET('/tickets', { params: { query: { ...queryFor(k), pageSize: 1 } } })).total ?? 0,
    })),
  });
  const countOf = (k: TabKey) => counts[tabs.indexOf(k)]?.data;

  const tabLabel = (k: TabKey, text: string) => {
    const n = countOf(k);
    const alert = k === 'reassign' && (n ?? 0) > 0;
    const active = tab === k;
    return (
      <Stack direction="row" spacing={1} alignItems="center">
        <span>{text}</span>
        <Box
          component="span"
          aria-label={`${n ?? 'loading'} tickets`}
          sx={{
            minWidth: 22,
            height: 20,
            px: 0.75,
            borderRadius: 10,
            display: 'inline-grid',
            placeItems: 'center',
            fontSize: 12,
            fontWeight: 700,
            lineHeight: 1,
            color: alert ? '#FFFFFF' : active ? 'primary.contrastText' : 'text.secondary',
            bgcolor: alert ? 'error.main' : active ? 'primary.main' : 'action.selected',
          }}
        >
          {n ?? '…'}
        </Box>
      </Stack>
    );
  };

  const columns = useMemo<GridColDef<Schemas['TicketSummary']>[]>(
    () => [
      { field: 'reference', headerName: 'Ref', width: 110 },
      {
        field: 'title',
        headerName: 'Title',
        flex: 1,
        minWidth: 200,
        renderCell: (p) => (
          <Stack direction="row" spacing={1} alignItems="center" sx={{ height: '100%' }}>
            <span>{p.row.title}</span>
            {p.row.needsReassignment && <Chip size="small" color="error" label="Needs reassignment" />}
          </Stack>
        ),
      },
      { field: 'status', headerName: 'Status', width: 130, renderCell: (p) => <StatusChip status={p.row.status} /> },
      {
        field: 'priority',
        headerName: 'Priority',
        width: 140,
        renderCell: (p) => <PriorityChip code={p.row.priority?.code} name={p.row.priority?.name} />,
      },
      { field: 'sla', headerName: 'SLA', width: 170, renderCell: (p) => <SlaBadge sla={p.row.sla} /> },
      { field: 'assignee', headerName: 'Assignee', width: 150, valueGetter: (_v, row) => row.assignee?.displayName ?? '—' },
      { field: 'requester', headerName: 'Requester', width: 150, valueGetter: (_v, row) => row.requester?.displayName },
      { field: 'createdAt', headerName: 'Created', width: 170, valueFormatter: (v) => fmtDateTime(v as string) },
    ],
    [],
  );

  const setTab = (k: TabKey) => {
    const next = new URLSearchParams(params);
    next.set('tab', k);
    setParams(next, { replace: true });
    setPaging((p) => ({ ...p, page: 0 }));
  };

  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap>
        <Typography variant="h5" component="h1">
          Queue
        </Typography>
        <TextField
          select
          label="Sort by"
          value={sort}
          onChange={(e) => {
            const next = new URLSearchParams(params);
            next.set('sort', e.target.value);
            setParams(next, { replace: true });
          }}
          sx={{ width: 200 }}
        >
          <MenuItem value="priority">Priority</MenuItem>
          <MenuItem value="resolutionDueAt">Resolution due</MenuItem>
          <MenuItem value="-createdAt">Newest</MenuItem>
        </TextField>
      </Stack>
      <Paper>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" allowScrollButtonsMobile>
          <Tab value="mine" label={tabLabel('mine', 'My Queue')} />
          <Tab value="team" label={tabLabel('team', user?.role === 'ADMIN' ? 'All open' : 'Team Queue')} />
          <Tab value="unassigned" label={tabLabel('unassigned', 'Unassigned')} />
          {leadOrAdmin && <Tab value="reassign" label={tabLabel('reassign', 'Needs reassignment')} />}
        </Tabs>
      </Paper>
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
          pageSizeOptions={[10, 25, 50, 100]}
          disableColumnMenu
          disableRowSelectionOnClick
          onRowClick={(p) => navigate(`/tickets/${p.row.reference}`)}
          sx={{ '& .MuiDataGrid-row': { cursor: 'pointer' } }}
          localeText={{ noRowsLabel: 'Nothing here — nice work.' }}
        />
      </Box>
    </Stack>
  );
}
