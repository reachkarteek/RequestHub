import { Box, Chip, Link, Stack, Typography } from '@mui/material';
import { DataGrid, type GridColDef, type GridPaginationModel } from '@mui/x-data-grid';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { api, unwrap, type Schemas } from '../../api/client';
import { fmtDateTime } from '../../lib/format';

type Row = Schemas['InboundEmail'];

const RESULT: Record<string, { label: string; color: 'success' | 'info' | 'warning' | 'error' | 'default' }> = {
  TICKET_CREATED: { label: 'Ticket created', color: 'success' },
  COMMENT_ADDED: { label: 'Comment added', color: 'info' },
  REJECTED_UNKNOWN_SENDER: { label: 'Unknown sender', color: 'warning' },
  REJECTED_INVALID: { label: 'Rejected', color: 'error' },
  DUPLICATE: { label: 'Duplicate', color: 'default' },
};

const columns: GridColDef<Row>[] = [
  { field: 'receivedAt', headerName: 'Received', width: 180, valueFormatter: (v) => fmtDateTime(v as string) },
  { field: 'fromAddress', headerName: 'From', width: 220 },
  { field: 'subject', headerName: 'Subject', flex: 1, minWidth: 200 },
  {
    field: 'result',
    headerName: 'Result',
    width: 160,
    renderCell: (p) => {
      const r = RESULT[p.row.result ?? ''] ?? { label: p.row.result, color: 'default' as const };
      return <Chip size="small" label={r.label} color={r.color} />;
    },
  },
  {
    field: 'ticketReference',
    headerName: 'Ticket',
    width: 120,
    renderCell: (p) =>
      p.row.ticketReference ? (
        <Link component={RouterLink} to={`/tickets/${p.row.ticketReference}`}>
          {p.row.ticketReference}
        </Link>
      ) : (
        '—'
      ),
  },
  { field: 'error', headerName: 'Detail', width: 240, valueGetter: (v) => v ?? '' },
];

/** Inbound email intake log (US4). */
export function EmailLogPage() {
  const [paging, setPaging] = useState<GridPaginationModel>({ page: 0, pageSize: 25 });
  const { data, isFetching } = useQuery({
    queryKey: ['inbound-emails', paging],
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
    queryFn: async () =>
      unwrap(
        await api.GET('/admin/inbound-emails', {
          params: { query: { page: paging.page + 1, pageSize: paging.pageSize } },
        }),
      ),
  });
  return (
    <Stack spacing={2}>
      <Typography variant="h5" component="h1">
        Email log
      </Typography>
      <Typography color="text.secondary">
        Messages sent to the support mailbox and what happened to each. Refreshes every 30 seconds.
      </Typography>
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
    </Stack>
  );
}
