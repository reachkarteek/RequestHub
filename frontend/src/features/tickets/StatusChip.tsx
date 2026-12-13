import { Chip } from '@mui/material';
import { STATUS_COLORS, STATUS_LABELS } from '../../lib/format';

export function StatusChip({ status, size = 'small' }: { status?: string; size?: 'small' | 'medium' }) {
  if (!status) return null;
  return <Chip size={size} label={STATUS_LABELS[status] ?? status} color={STATUS_COLORS[status] ?? 'default'} />;
}

const PRIORITY_COLORS: Record<string, 'error' | 'warning' | 'info' | 'default'> = {
  P1: 'error',
  P2: 'warning',
  P3: 'info',
  P4: 'default',
};

export function PriorityChip({ code, name }: { code?: string; name?: string }) {
  if (!code) return null;
  return <Chip size="small" variant="outlined" label={`${code} · ${name ?? ''}`} color={PRIORITY_COLORS[code]} />;
}
