import { Chip, Tooltip } from '@mui/material';
import type { Schemas } from '../api/client';
import { fmtDateTime, fmtDuration } from '../lib/format';

type Sla = Schemas['SlaInfo'];

const STYLE: Record<string, { label: string; color: 'success' | 'warning' | 'error' | 'default' | 'info' }> = {
  ON_TRACK: { label: 'On track', color: 'success' },
  AT_RISK: { label: 'At risk', color: 'warning' },
  BREACHED: { label: 'Breached', color: 'error' },
  PAUSED: { label: 'Paused', color: 'info' },
  MET: { label: 'Met', color: 'default' },
};

/** SLA state with remaining time (FR-019). Colour is paired with a text label for accessibility. */
export function SlaBadge({ sla }: { sla?: Sla | null }) {
  if (!sla?.state) return <span aria-label="No SLA">—</span>;
  const s = STYLE[sla.state] ?? { label: sla.state, color: 'default' as const };
  const remaining =
    sla.remainingSeconds != null && sla.state !== 'MET' && sla.state !== 'PAUSED'
      ? ` · ${sla.remainingSeconds >= 0 ? fmtDuration(sla.remainingSeconds) + ' left' : fmtDuration(-sla.remainingSeconds) + ' over'}`
      : '';
  return (
    <Tooltip title={`Response due ${fmtDateTime(sla.responseDueAt)} · Resolution due ${fmtDateTime(sla.resolutionDueAt)}`}>
      <Chip size="small" color={s.color} label={`${s.label}${remaining}`} variant={sla.state === 'MET' ? 'outlined' : 'filled'} />
    </Tooltip>
  );
}
