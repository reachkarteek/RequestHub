import {
  Box, Chip, Dialog, DialogContent, DialogTitle, Grid2 as Grid, Stack, TextField, Typography,
} from '@mui/material';
import { DataGrid, type GridColDef, type GridPaginationModel } from '@mui/x-data-grid';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, unwrap, type Schemas } from '../../api/client';
import { fmtDateTime } from '../../lib/format';

type Entry = Schemas['AuditEntry'];

function Diff({ entry }: { entry: Entry }) {
  const before = (entry.before ?? {}) as Record<string, unknown>;
  const after = (entry.after ?? {}) as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  if (!keys.length) return <Typography color="text.secondary">No field changes recorded.</Typography>;
  return (
    <Stack spacing={1}>
      {keys.map((k) => (
        <Grid container key={k} spacing={1} sx={{ borderBottom: 1, borderColor: 'divider', pb: 1 }}>
          <Grid size={{ xs: 12, sm: 3 }}><Typography variant="subtitle2">{k}</Typography></Grid>
          <Grid size={{ xs: 6, sm: 4.5 }}>
            <Typography variant="body2" sx={{ bgcolor: '#fdecea', p: 0.5, borderRadius: 1, wordBreak: 'break-word' }}>
              {k in before ? JSON.stringify(before[k]) : '—'}
            </Typography>
          </Grid>
          <Grid size={{ xs: 6, sm: 4.5 }}>
            <Typography variant="body2" sx={{ bgcolor: '#e8f5e9', p: 0.5, borderRadius: 1, wordBreak: 'break-word' }}>
              {k in after ? JSON.stringify(after[k]) : '—'}
            </Typography>
          </Grid>
        </Grid>
      ))}
    </Stack>
  );
}

/** Read-only audit search (FR-033). */
export function AuditLogPage() {
  const [paging, setPaging] = useState<GridPaginationModel>({ page: 0, pageSize: 50 });
  const [f, setF] = useState({ action: '', entityType: '', entityId: '', from: '', to: '' });
  const [selected, setSelected] = useState<Entry | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF({ ...f, [k]: e.target.value });
    setPaging((p) => ({ ...p, page: 0 }));
  };

  const { data, isFetching } = useQuery({
    queryKey: ['audit', f, paging],
    placeholderData: keepPreviousData,
    queryFn: async () =>
      unwrap(await api.GET('/audit', {
        params: {
          query: {
            action: f.action || undefined,
            entityType: f.entityType || undefined,
            entityId: f.entityId || undefined,
            from: f.from ? new Date(f.from).toISOString() : undefined,
            to: f.to ? new Date(`${f.to}T23:59:59`).toISOString() : undefined,
            page: paging.page + 1,
            pageSize: paging.pageSize,
          },
        },
      })),
  });

  const columns: GridColDef<Entry>[] = [
    { field: 'occurredAt', headerName: 'When', width: 180, valueFormatter: (v) => fmtDateTime(v as string) },
    { field: 'actor', headerName: 'Actor', width: 170, valueGetter: (_v, r) => r.actor?.displayName ?? 'System' },
    { field: 'actorRole', headerName: 'Role', width: 120, valueGetter: (v) => v ?? '' },
    { field: 'action', headerName: 'Action', width: 220 },
    { field: 'entityType', headerName: 'Entity', width: 110 },
    { field: 'entityId', headerName: 'Entity id', flex: 1, minWidth: 200 },
    {
      field: 'source',
      headerName: 'Source',
      width: 140,
      renderCell: (p) => <Chip size="small" variant="outlined" label={p.row.source} color={p.row.source === 'AI_SUGGESTED' ? 'secondary' : 'default'} />,
    },
  ];

  return (
    <Stack spacing={2}>
      <Typography variant="h5" component="h1">Audit log</Typography>
      <Typography color="text.secondary">Every ticket, sign-in and administrative change. Entries cannot be edited or deleted. Click a row for before/after values.</Typography>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
        <TextField label="Action (prefix)" placeholder="ticket." value={f.action} onChange={set('action')} />
        <TextField label="Entity type" placeholder="ticket, user…" value={f.entityType} onChange={set('entityType')} />
        <TextField label="Entity id" value={f.entityId} onChange={set('entityId')} />
        <TextField label="From" type="date" value={f.from} onChange={set('from')} slotProps={{ inputLabel: { shrink: true } }} />
        <TextField label="To" type="date" value={f.to} onChange={set('to')} slotProps={{ inputLabel: { shrink: true } }} />
      </Stack>
      <Box sx={{ height: 640, bgcolor: 'background.paper' }}>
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
          onRowClick={(p) => setSelected(p.row)}
          sx={{ '& .MuiDataGrid-row': { cursor: 'pointer' } }}
        />
      </Box>
      {selected && (
        <Dialog open onClose={() => setSelected(null)} fullWidth maxWidth="md">
          <DialogTitle>{selected.action} · {fmtDateTime(selected.occurredAt)}</DialogTitle>
          <DialogContent>
            <Typography variant="body2" color="text.secondary" gutterBottom>
              {selected.actor?.displayName ?? 'System'} · {selected.entityType} {selected.entityId} · request {selected.requestId ?? '—'}
            </Typography>
            <Diff entry={selected} />
          </DialogContent>
        </Dialog>
      )}
    </Stack>
  );
}
