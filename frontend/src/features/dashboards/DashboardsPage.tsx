import {
  Alert, Box, CardActionArea, CircularProgress, Grid2 as Grid, Paper, Stack, Tab, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, Tabs, Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { api, unwrap, type Schemas } from '../../api/client';
import { problemMessage } from '../../lib/problem';
import { STATUS_LABELS } from '../../lib/format';
import { DashboardFilters, ExportCsvButton, useDashboardFilters, type Filters } from './DashboardFilters';

type Report = 'open-tickets' | 'sla-compliance' | 'trends' | 'team-performance' | 'category-analysis';
type Result = Schemas['ReportResult'];

const TABS: { key: Report; label: string }[] = [
  { key: 'open-tickets', label: 'Open Tickets' },
  { key: 'sla-compliance', label: 'SLA Compliance' },
  { key: 'trends', label: 'Trends' },
  { key: 'team-performance', label: 'Team Performance' },
  { key: 'category-analysis', label: 'Category Analysis' },
];

const COLORS = { primary: '#087EA4', secondary: '#58C4DC', warn: '#C25B00' };

export type KpiTone = 'primary' | 'info' | 'success' | 'warning' | 'error' | 'violet' | 'neutral';

const TONES: Record<KpiTone, string> = {
  primary: '#087EA4',
  info: '#2F80ED',
  success: '#13845F',
  warning: '#C25B00',
  error: '#D1373F',
  violet: '#6E56CF',
  neutral: '#5E687E',
};

/**
 * KPI tile with a tinted icon and accent bar. With `to`, the whole tile is a link to the list
 * behind the number.
 */
export function Kpi({ label, value, suffix, to, icon, tone = 'primary', hint }: {
  label: string;
  value?: number;
  suffix?: string;
  to?: string;
  icon?: ReactNode;
  tone?: KpiTone;
  hint?: string;
}) {
  const color = TONES[tone];
  const body = (
    <Box sx={{ px: 1.75, py: 1.25, display: 'flex', gap: 1.5, alignItems: 'center', height: '100%' }}>
      {icon && (
        <Box
          sx={{
            flexShrink: 0,
            display: 'grid',
            placeItems: 'center',
            width: 34,
            height: 34,
            borderRadius: 2,
            color,
            bgcolor: alpha(color, 0.1),
            '& svg': { fontSize: 20 },
          }}
        >
          {icon}
        </Box>
      )}
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, display: 'block' }} noWrap title={label}>
          {label}
        </Typography>
        <Typography component="p" sx={{ fontSize: 22, fontWeight: 800, lineHeight: 1.2, letterSpacing: '-0.01em' }}>
          {value ?? '—'}
          {value !== undefined && suffix && (
            <Box component="span" sx={{ fontSize: 13, fontWeight: 700, color: 'text.secondary', ml: 0.25 }}>{suffix}</Box>
          )}
          {hint && (
            <Box component="span" sx={{ fontSize: 12, fontWeight: 500, color: 'text.secondary', ml: 1 }}>{hint}</Box>
          )}
        </Typography>
      </Box>
    </Box>
  );
  const frame = {
    height: '100%',
    position: 'relative' as const,
    overflow: 'hidden',
    '&::before': { content: '""', position: 'absolute', inset: '0 auto 0 0', width: 3, bgcolor: color },
  };
  if (!to) return <Paper sx={frame}>{body}</Paper>;
  return (
    <Paper
      sx={{
        ...frame,
        transition: 'transform 120ms ease, box-shadow 120ms ease',
        '&:hover': { transform: 'translateY(-2px)', boxShadow: 4, borderColor: alpha(color, 0.4) },
      }}
    >
      <CardActionArea
        component={RouterLink}
        to={to}
        aria-label={`${label}: ${value ?? 'loading'}${value !== undefined && suffix ? suffix : ''} — view tickets`}
        sx={{ height: '100%', borderRadius: 'inherit' }}
      >
        {body}
      </CardActionArea>
    </Paper>
  );
}

function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Paper sx={{ p: 2 }}>
      <Typography variant="subtitle1" gutterBottom>{title}</Typography>
      <Box sx={{ height: 280 }}>{children}</Box>
    </Paper>
  );
}

function DataTable({ rows }: { rows: Record<string, unknown>[] }) {
  if (!rows.length) return <Typography color="text.secondary">No data for these filters.</Typography>;
  const cols = Object.keys(rows[0]).filter((c) => !c.endsWith('Id'));
  const head = (c: string) => c.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase());
  return (
    <TableContainer component={Paper}>
      <Table size="small">
        <TableHead>
          <TableRow>{cols.map((c) => <TableCell key={c}>{head(c)}</TableCell>)}</TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r, i) => (
            <TableRow key={i}>
              {cols.map((c) => <TableCell key={c}>{r[c] === null || r[c] === undefined ? '—' : String(r[c])}</TableCell>)}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

const points = (r: Result, key: string) => r.series?.find((s) => s.key === key)?.points ?? [];

function Body({ report, data }: { report: Report; data: Result }) {
  const t = (data.totals ?? {}) as Record<string, number>;
  const rows = (data.rows ?? []) as Record<string, unknown>[];
  switch (report) {
    case 'open-tickets':
      return (
        <Stack spacing={2}>
          <Grid container spacing={2}>
            <Grid size={{ xs: 6, md: 3 }}><Kpi label="Open" value={t.open} /></Grid>
            <Grid size={{ xs: 6, md: 3 }}><Kpi label="Unassigned" value={t.unassigned} /></Grid>
            <Grid size={{ xs: 6, md: 3 }}><Kpi label="Overdue" value={t.overdue} /></Grid>
            <Grid size={{ xs: 6, md: 3 }}><Kpi label="Needs reassignment" value={t.needsReassignment} /></Grid>
          </Grid>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 6 }}>
              <ChartCard title="By status">
                <ResponsiveContainer>
                  <BarChart data={points(data, 'byStatus').map((p) => ({ ...p, x: STATUS_LABELS[p.x ?? ''] ?? p.x }))}>
                    <CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="x" /><YAxis allowDecimals={false} /><Tooltip />
                    <Bar dataKey="y" name="Tickets" fill={COLORS.primary} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <ChartCard title="By priority">
                <ResponsiveContainer>
                  <BarChart data={points(data, 'byPriority')}>
                    <CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="x" /><YAxis allowDecimals={false} /><Tooltip />
                    <Bar dataKey="y" name="Tickets" fill={COLORS.secondary} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </Grid>
          </Grid>
          <Typography variant="subtitle1">By assignee</Typography>
          <DataTable rows={rows} />
        </Stack>
      );
    case 'sla-compliance': {
      const merged = points(data, 'responsePctByPriority').map((p, i) => ({
        x: p.x,
        response: p.y,
        resolution: points(data, 'resolutionPctByPriority')[i]?.y,
      }));
      return (
        <Stack spacing={2}>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 6 }}><Kpi label={`Response met (${t.responseMet ?? 0}/${t.responseTotal ?? 0})`} value={t.responseCompliancePct} suffix="%" /></Grid>
            <Grid size={{ xs: 12, md: 6 }}><Kpi label={`Resolution met (${t.resolutionMet ?? 0}/${t.resolutionTotal ?? 0})`} value={t.resolutionCompliancePct} suffix="%" /></Grid>
          </Grid>
          <ChartCard title="Compliance by priority (%)">
            <ResponsiveContainer>
              <BarChart data={merged}>
                <CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="x" /><YAxis domain={[0, 100]} /><Tooltip /><Legend />
                <Bar dataKey="response" name="Response %" fill={COLORS.primary} />
                <Bar dataKey="resolution" name="Resolution %" fill={COLORS.secondary} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <DataTable rows={rows} />
        </Stack>
      );
    }
    case 'trends':
      return (
        <Stack spacing={2}>
          <Grid container spacing={2}>
            <Grid size={{ xs: 6 }}><Kpi label="Created" value={t.created} /></Grid>
            <Grid size={{ xs: 6 }}><Kpi label="Resolved" value={t.resolved} /></Grid>
          </Grid>
          <ChartCard title="Created vs resolved">
            <ResponsiveContainer>
              <LineChart data={rows}>
                <CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="period" /><YAxis allowDecimals={false} /><Tooltip /><Legend />
                <Line type="monotone" dataKey="created" name="Created" stroke={COLORS.primary} strokeWidth={2} />
                <Line type="monotone" dataKey="resolved" name="Resolved" stroke={COLORS.secondary} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>
        </Stack>
      );
    case 'team-performance':
      return (
        <Stack spacing={2}>
          <ChartCard title="Resolved by analyst">
            <ResponsiveContainer>
              <BarChart data={points(data, 'resolvedByAnalyst')}>
                <CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="x" /><YAxis allowDecimals={false} /><Tooltip />
                <Bar dataKey="y" name="Resolved" fill={COLORS.primary} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <DataTable rows={rows} />
        </Stack>
      );
    case 'category-analysis':
      return (
        <Stack spacing={2}>
          <ChartCard title="Volume by category">
            <ResponsiveContainer>
              <BarChart data={points(data, 'volume')}>
                <CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="x" /><YAxis allowDecimals={false} /><Tooltip />
                <Bar dataKey="y" name="Tickets" fill={COLORS.warn} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <DataTable rows={rows} />
        </Stack>
      );
  }
}

export function useReport(report: Report, filters: Filters) {
  return useQuery({
    queryKey: ['report', report, filters],
    queryFn: async () =>
      unwrap(await api.GET('/reports/{report}', { params: { path: { report }, query: filters } })),
  });
}

/** Five dashboards for team leads and administrators (FR-024). */
export function DashboardsPage() {
  const { report = 'open-tickets' } = useParams<{ report: Report }>();
  const navigate = useNavigate();
  const [filters, setFilter] = useDashboardFilters();
  const current = (TABS.find((t) => t.key === report)?.key ?? 'open-tickets') as Report;
  const { data, isLoading, error } = useReport(current, filters);

  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap>
        <Typography variant="h5" component="h1">Dashboards</Typography>
        <ExportCsvButton report={current} filters={filters} />
      </Stack>
      <Paper>
        <Tabs
          value={current}
          onChange={(_, v) => navigate({ pathname: `/dashboards/${v}`, search: window.location.search })}
          variant="scrollable"
          allowScrollButtonsMobile
        >
          {TABS.map((t) => <Tab key={t.key} value={t.key} label={t.label} />)}
        </Tabs>
      </Paper>
      <DashboardFilters filters={filters} onChange={setFilter} showGranularity={current === 'trends'} />
      {isLoading && <CircularProgress />}
      {error && <Alert severity="error">{problemMessage(error)}</Alert>}
      {data && <Body report={current} data={data} />}
    </Stack>
  );
}
