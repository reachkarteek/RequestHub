import DownloadIcon from '@mui/icons-material/Download';
import { Button, MenuItem, Paper, Stack, TextField } from '@mui/material';
import { useSearchParams } from 'react-router-dom';
import { authFetch, apiUrl } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { useNotifier } from '../../lib/notifier';
import { ApiError } from '../../lib/problem';
import { useLookups } from '../tickets/hooks';

export interface Filters {
  from?: string;
  to?: string;
  teamId?: string;
  categoryId?: string;
  priority?: 'P1' | 'P2' | 'P3' | 'P4';
  granularity?: 'day' | 'week' | 'month';
}

const KEYS: (keyof Filters)[] = ['from', 'to', 'teamId', 'categoryId', 'priority', 'granularity'];

/** Dashboard filters, kept in the URL so views are shareable and reload-safe. */
export function useDashboardFilters(): [Filters, (k: keyof Filters, v: string) => void] {
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || undefined])) as Filters;
  const set = (k: keyof Filters, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };
  return [filters, set];
}

export function DashboardFilters({ filters, onChange, showGranularity }: {
  filters: Filters;
  onChange: (k: keyof Filters, v: string) => void;
  showGranularity?: boolean;
}) {
  const { user } = useAuth();
  const { data: lookups } = useLookups();
  return (
    <Paper sx={{ p: 2 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} useFlexGap flexWrap="wrap">
        <TextField label="From" type="date" value={filters.from ?? ''} onChange={(e) => onChange('from', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={{ maxWidth: { md: 170 } }} />
        <TextField label="To" type="date" value={filters.to ?? ''} onChange={(e) => onChange('to', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={{ maxWidth: { md: 170 } }} />
        {user?.role === 'ADMIN' && (
          <TextField select label="Team" value={filters.teamId ?? ''} onChange={(e) => onChange('teamId', e.target.value)} sx={{ maxWidth: { md: 200 } }}>
            <MenuItem value="">All teams</MenuItem>
            {lookups?.teams.map((t) => (
              <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>
            ))}
          </TextField>
        )}
        <TextField select label="Category" value={filters.categoryId ?? ''} onChange={(e) => onChange('categoryId', e.target.value)} sx={{ maxWidth: { md: 200 } }}>
          <MenuItem value="">All categories</MenuItem>
          {lookups?.categories.map((c) => (
            <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>
          ))}
        </TextField>
        <TextField select label="Priority" value={filters.priority ?? ''} onChange={(e) => onChange('priority', e.target.value)} sx={{ maxWidth: { md: 150 } }}>
          <MenuItem value="">All priorities</MenuItem>
          {['P1', 'P2', 'P3', 'P4'].map((p) => (
            <MenuItem key={p} value={p}>{p}</MenuItem>
          ))}
        </TextField>
        {showGranularity && (
          <TextField select label="Group by" value={filters.granularity ?? 'day'} onChange={(e) => onChange('granularity', e.target.value)} sx={{ maxWidth: { md: 140 } }}>
            <MenuItem value="day">Day</MenuItem>
            <MenuItem value="week">Week</MenuItem>
            <MenuItem value="month">Month</MenuItem>
          </TextField>
        )}
      </Stack>
    </Paper>
  );
}

/** Downloads the report as CSV with the current filters (FR-026). */
export function ExportCsvButton({ report, filters }: { report: string; filters: Filters }) {
  const { notifyError } = useNotifier();
  const download = async () => {
    const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]);
    try {
      const res = await authFetch(new Request(apiUrl(`/reports/${report}/export?${qs}`)));
      if (!res.ok) throw new ApiError({ type: 'about:blank', title: res.statusText, status: res.status });
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `${report}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      notifyError(e);
    }
  };
  return (
    <Button variant="outlined" startIcon={<DownloadIcon />} onClick={download}>
      Export CSV
    </Button>
  );
}
