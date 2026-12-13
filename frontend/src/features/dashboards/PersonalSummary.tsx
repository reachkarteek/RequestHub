import {
  Box, Button, CircularProgress, Grid2 as Grid, Paper, Stack, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Typography,
} from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { api, unwrap } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { SlaBadge } from '../../components/SlaBadge';
import { fmtDuration } from '../../lib/format';
import { useNotifier } from '../../lib/notifier';
import { ApiError } from '../../lib/problem';
import { PriorityChip } from '../tickets/StatusChip';
import { Kpi, type KpiTone } from './DashboardsPage';
import AssignmentIcon from '@mui/icons-material/AssignmentIndOutlined';
import DoneIcon from '@mui/icons-material/TaskAltOutlined';
import ErrorIcon from '@mui/icons-material/ReportGmailerrorredOutlined';
import InboxIcon from '@mui/icons-material/MoveToInboxOutlined';
import PauseIcon from '@mui/icons-material/PauseCircleOutline';
import ReplyIcon from '@mui/icons-material/ReplyOutlined';
import TimerIcon from '@mui/icons-material/TimerOutlined';
import WarningIcon from '@mui/icons-material/WarningAmberOutlined';
import AddIcon from '@mui/icons-material/AddCircleOutline';
import { alpha } from '@mui/material/styles';
import { PALETTE as P } from '../../lib/brand';

const OPEN = 'NEW,ASSIGNED,IN_PROGRESS,PENDING_USER';

/** Green at ≥ 90%, amber at ≥ 75%, red below. */
const slaTone = (pct?: number): KpiTone => (pct === undefined ? 'neutral' : pct >= 90 ? 'success' : pct >= 75 ? 'warning' : 'error');
const UNASSIGNED_LIMIT = 10;

/** Ticket-list URLs using the same filters as the summary counts, so tile numbers match the lists. */
export function summaryLinks(since?: string) {
  const list = (p: Record<string, string>) => `/tickets?${new URLSearchParams({ assignee: 'me', ...p })}`;
  return {
    open: list({ status: OPEN }),
    onHold: list({ status: 'PENDING_USER' }),
    unassigned: '/queue?tab=unassigned',
    atRisk: list({ status: OPEN, slaState: 'AT_RISK' }),
    breached: list({ status: OPEN, slaState: 'BREACHED' }),
    resolved: list(since ? { resolvedFrom: since } : { status: 'RESOLVED,CLOSED' }),
    responded: list(since ? { respondedFrom: since } : { status: OPEN }),
  };
}

/** Personal workload and SLA summary for analysts and team leads (FR-025); every tile opens its tickets. */
export function PersonalSummary() {
  const { data } = useQuery({
    queryKey: ['me', 'summary'],
    refetchInterval: 60_000,
    queryFn: async () => unwrap(await api.GET('/me/summary')),
  });
  const to = summaryLinks(data?.resolvedSince);
  const tile = { xs: 12, sm: 6, lg: 3 } as const;
  return (
    <Stack spacing={1.5}>
      <Grid container spacing={1.5}>
        <Grid size={tile}><Kpi label="Open assigned to me" value={data?.openAssigned} to={to.open} icon={<AssignmentIcon />} tone="primary" /></Grid>
        <Grid size={tile}><Kpi label="On hold" value={data?.onHold} to={to.onHold} icon={<PauseIcon />} tone="violet" hint="Waiting on requester" /></Grid>
        <Grid size={tile}><Kpi label="At risk" value={data?.atRisk} to={to.atRisk} icon={<WarningIcon />} tone="warning" hint="SLA deadline close" /></Grid>
        <Grid size={tile}><Kpi label="Breached" value={data?.breached} to={to.breached} icon={<ErrorIcon />} tone="error" hint="SLA missed" /></Grid>
      </Grid>
      <Grid container spacing={1.5}>
        <Grid size={tile}><Kpi label="Unassigned in my team" value={data?.unassigned} to={to.unassigned} icon={<InboxIcon />} tone="info" hint="Ready to pick up" /></Grid>
        <Grid size={tile}><Kpi label="Resolved (30 days)" value={data?.resolvedLast30Days} to={to.resolved} icon={<DoneIcon />} tone="success" /></Grid>
        <Grid size={tile}>
          <Kpi label={`First response SLA (${data?.respondedLast30Days ?? 0} in 30d)`} value={data?.responseCompliancePct} suffix="%" to={to.responded} icon={<ReplyIcon />} tone={slaTone(data?.responseCompliancePct)} />
        </Grid>
        <Grid size={tile}>
          <Kpi label={`Resolution SLA (${data?.resolvedLast30Days ?? 0} in 30d)`} value={data?.resolutionCompliancePct} suffix="%" to={to.resolved} icon={<TimerIcon />} tone={slaTone(data?.resolutionCompliancePct)} />
        </Grid>
      </Grid>
    </Stack>
  );
}

/** Most urgent unassigned tickets in the user's queue, with one-click self-assignment. */
export function UnassignedTickets() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { notify, notifyError } = useNotifier();
  const [busy, setBusy] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['tickets', 'home-unassigned'],
    refetchInterval: 60_000,
    queryFn: async () =>
      unwrap(
        await api.GET('/tickets', {
          params: { query: { assigneeId: 'unassigned', status: ['NEW'], sort: 'priority', pageSize: UNASSIGNED_LIMIT } },
        }),
      ),
  });

  const assignToMe = async (id: string, reference: string) => {
    setBusy(id);
    try {
      // The list row has no version, so read the ticket first for the optimistic-lock check.
      const t = unwrap(await api.GET('/tickets/{ticketId}', { params: { path: { ticketId: id } } }));
      unwrap(
        await api.PUT('/tickets/{ticketId}/assignment', {
          params: { path: { ticketId: id } },
          body: { assigneeId: 'me', version: t.version! },
        }),
      );
      notify(`${reference} assigned to you`, 'success');
      void qc.invalidateQueries({ queryKey: ['tickets'] });
      void qc.invalidateQueries({ queryKey: ['me', 'summary'] });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        notify(`${reference} was just taken by someone else.`, 'warning');
        void qc.invalidateQueries({ queryKey: ['tickets'] });
      } else notifyError(e);
    } finally {
      setBusy(null);
    }
  };

  const items = data?.items ?? [];
  return (
    <Paper sx={{ p: 2 }} component="section" aria-labelledby="unassigned-heading">
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
        <Typography id="unassigned-heading" variant="h6" component="h2">
          Unassigned tickets {data ? `(${data.total})` : ''}
        </Typography>
        <Button component={RouterLink} to="/queue?tab=unassigned" size="small">View all</Button>
      </Stack>
      {isLoading && <CircularProgress size={24} />}
      {!isLoading && items.length === 0 && (
        <Typography color="text.secondary">No unassigned tickets — the queue is clear.</Typography>
      )}
      {items.length > 0 && (
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Ref</TableCell>
                <TableCell>Title</TableCell>
                <TableCell>Priority</TableCell>
                <TableCell>SLA</TableCell>
                <TableCell>Waiting</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((t) => (
                <TableRow
                  key={t.id}
                  hover
                  sx={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/tickets/${t.reference}`)}
                >
                  <TableCell>{t.reference}</TableCell>
                  <TableCell sx={{ maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {t.title}
                  </TableCell>
                  <TableCell><PriorityChip code={t.priority?.code} name={t.priority?.name} /></TableCell>
                  <TableCell><SlaBadge sla={t.sla} /></TableCell>
                  <TableCell>{fmtDuration((Date.now() - new Date(t.createdAt!).getTime()) / 1000)}</TableCell>
                  <TableCell align="right">
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={busy === t.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        void assignToMe(t.id!, t.reference!);
                      }}
                    >
                      Assign to me
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      {(data?.total ?? 0) > items.length && (
        <Box sx={{ mt: 1 }}>
          <Button component={RouterLink} to="/queue?tab=unassigned" size="small">
            {(data?.total ?? 0) - items.length} more in the queue
          </Button>
        </Box>
      )}
    </Paper>
  );
}

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

const heroButton = {
  color: '#FFFFFF',
  border: `1px solid ${alpha('#FFFFFF', 0.3)}`,
  '&:hover': { borderColor: P.cyan, bgcolor: alpha(P.cyan, 0.1) },
};

/** Compact welcome banner in the React palette with quick actions. */
function HomeHero() {
  const { user } = useAuth();
  const first = user?.displayName?.split(' ')[0] ?? '';
  return (
    <Box
      sx={{
        borderRadius: 3,
        px: { xs: 2.5, md: 3 },
        py: 2,
        color: '#FFFFFF',
        display: 'flex',
        flexDirection: { xs: 'column', md: 'row' },
        alignItems: { xs: 'flex-start', md: 'center' },
        justifyContent: 'space-between',
        gap: 2,
        background: `radial-gradient(420px 160px at 100% 0%, ${alpha(P.cyan, 0.3)}, transparent 70%),
                     linear-gradient(120deg, ${P.inkDeep} 0%, ${P.ink} 60%, ${P.blueDark} 100%)`,
      }}
    >
      <Box>
        <Typography variant="h6" component="h1" sx={{ lineHeight: 1.3 }}>
          {greeting()}, {first}
        </Typography>
        <Typography variant="body2" sx={{ color: P.onDarkMuted }}>
          {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} · Here’s
          your workload at a glance.
        </Typography>
      </Box>
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        <Button size="small" component={RouterLink} to="/queue?tab=mine" variant="contained" color="secondary" sx={{ background: P.cyan, color: P.ink, '&:hover': { background: P.cyanSoft } }}>
          Open my queue
        </Button>
        <Button size="small" component={RouterLink} to="/tickets/new" startIcon={<AddIcon />} sx={heroButton}>
          New request
        </Button>
        {user?.role === 'TEAM_LEAD' && (
          <Button size="small" component={RouterLink} to="/dashboards/open-tickets" sx={heroButton}>
            Team dashboards
          </Button>
        )}
      </Stack>
    </Box>
  );
}

export function HomePage() {
  return (
    <Stack spacing={3}>
      <HomeHero />
      <PersonalSummary />
      <UnassignedTickets />
    </Stack>
  );
}
