import AddIcon from '@mui/icons-material/Add';
import { Box, Button, Chip, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import { DataGrid, type GridColDef, type GridPaginationModel } from '@mui/x-data-grid';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import { api, unwrap, type Schemas } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { fmtDate, fmtDateTime, STATUS_LABELS } from '../../lib/format';
import { PriorityChip, StatusChip } from './StatusChip';
import type { TicketSummary } from './hooks';
import { SlaBadge } from '../../components/SlaBadge';

type Status = Schemas['TicketStatus'];
type SlaState = Schemas['SlaState'];

const OPEN_STATUSES = 'NEW,ASSIGNED,IN_PROGRESS,PENDING_USER';
const SLA_LABELS: Record<string, string> = {
  ON_TRACK: 'On track',
  AT_RISK: 'At risk',
  BREACHED: 'Breached',
  PAUSED: 'Paused',
  MET: 'Met',
};

/** "My Requests" for requesters, all visible tickets for staff (FR-017). */
export function TicketListPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [paging, setPaging] = useState<GridPaginationModel>({ page: 0, pageSize: 25 });
  const q = params.get('q') ?? '';
  const status = params.get('status') ?? '';
  const statuses = status ? (status.split(',') as Status[]) : [];
  const createdFrom = params.get('createdFrom') ?? '';
  const createdTo = params.get('createdTo') ?? '';
  // Set by links such as the Home summary tiles.
  const assignee = params.get('assignee') ?? '';
  const slaState = (params.get('slaState') ?? '') as SlaState | '';
  const resolvedFrom = params.get('resolvedFrom') ?? '';
  const respondedFrom = params.get('respondedFrom') ?? '';
  const isRequester = user?.role === 'REQUESTER';

  const chips = [
    assignee === 'me' && { key: 'assignee', label: 'Assigned to me' },
    statuses.length > 1 && {
      key: 'status',
      label: statuses.join(',') === OPEN_STATUSES ? 'Open' : statuses.map((s) => STATUS_LABELS[s]).join(' / '),
    },
    slaState && { key: 'slaState', label: `SLA: ${SLA_LABELS[slaState] ?? slaState}` },
    resolvedFrom && { key: 'resolvedFrom', label: `Resolved since ${fmtDate(resolvedFrom)}` },
    respondedFrom && { key: 'respondedFrom', label: `First response since ${fmtDate(respondedFrom)}` },
  ].filter(Boolean) as { key: string; label: string }[];

  const clearFilters = () => {
    setParams(new URLSearchParams(q ? { q } : {}), { replace: true });
    setPaging((p) => ({ ...p, page: 0 }));
  };

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
    setPaging((p) => ({ ...p, page: 0 }));
  };

  const { data, isFetching } = useQuery({
    queryKey: ['tickets', 'list', { q, status, createdFrom, createdTo, assignee, slaState, resolvedFrom, respondedFrom, paging }],
    placeholderData: keepPreviousData,
    queryFn: async () =>
      unwrap(
        await api.GET('/tickets', {
          params: {
            query: {
              q: q || undefined,
              status: statuses.length ? statuses : undefined,
              createdFrom: createdFrom || undefined,
              createdTo: createdTo || undefined,
              assigneeId: assignee || undefined,
              slaState: slaState || undefined,
              resolvedFrom: resolvedFrom || undefined,
              respondedFrom: respondedFrom || undefined,
              page: paging.page + 1,
              pageSize: paging.pageSize,
            },
          },
        }),
      ),
  });

  const columns = useMemo<GridColDef<TicketSummary>[]>(
    () => [
      { field: 'reference', headerName: 'Ref', width: 110 },
      { field: 'title', headerName: 'Title', flex: 1, minWidth: 200 },
      { field: 'status', headerName: 'Status', width: 130, renderCell: (p) => <StatusChip status={p.row.status} /> },
      {
        field: 'priority',
        headerName: 'Priority',
        width: 140,
        renderCell: (p) => <PriorityChip code={p.row.priority?.code} name={p.row.priority?.name} />,
      },
      ...(isRequester
        ? []
        : ([
            { field: 'assignee', headerName: 'Assignee', width: 160, valueGetter: (_v, row) => row.assignee?.displayName ?? '—' },
            { field: 'sla', headerName: 'SLA', width: 150, sortable: false, renderCell: (p) => <SlaBadge sla={p.row.sla} /> },
          ] as GridColDef<TicketSummary>[])),
      { field: 'createdAt', headerName: 'Created', width: 170, valueFormatter: (v) => fmtDateTime(v as string) },
    ],
    [isRequester],
  );

  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="h5" component="h1">
          {isRequester ? 'My Requests' : assignee === 'me' ? 'My tickets' : 'Tickets'}
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} component={RouterLink} to="/tickets/new">
          New request
        </Button>
      </Stack>
      <Paper sx={{ p: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <TextField
            label="Search (text or SR-reference)"
            defaultValue={q}
            onKeyDown={(e) => e.key === 'Enter' && set('q', (e.target as HTMLInputElement).value)}
            onBlur={(e) => e.target.value !== q && set('q', e.target.value)}
          />
          <TextField
            select
            label="Status"
            value={statuses.length === 1 ? status : ''}
            onChange={(e) => set('status', e.target.value)}
            sx={{ minWidth: 160 }}
          >
            <MenuItem value="">Any</MenuItem>
            {Object.entries(STATUS_LABELS).map(([k, v]) => (
              <MenuItem key={k} value={k}>
                {v}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="Created from"
            type="date"
            value={createdFrom}
            onChange={(e) => set('createdFrom', e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            label="Created to"
            type="date"
            value={createdTo}
            onChange={(e) => set('createdTo', e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
        </Stack>
        {chips.length > 0 && (
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 2 }} aria-label="Active filters">
            <Typography variant="body2" color="text.secondary">Filtered by:</Typography>
            {chips.map((c) => (
              <Chip key={c.key} label={c.label} size="small" onDelete={() => set(c.key, '')} />
            ))}
            <Button size="small" onClick={clearFilters}>Clear filters</Button>
          </Stack>
        )}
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
          localeText={{ noRowsLabel: isRequester ? 'You have not raised any requests yet.' : 'No tickets match.' }}
        />
      </Box>
    </Stack>
  );
}
