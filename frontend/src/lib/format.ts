export const fmtDateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';

export const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '—';

export const STATUS_LABELS: Record<string, string> = {
  NEW: 'New',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In Progress',
  PENDING_USER: 'Pending User',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};

export const STATUS_COLORS: Record<string, 'default' | 'primary' | 'secondary' | 'warning' | 'success' | 'info'> = {
  NEW: 'info',
  ASSIGNED: 'primary',
  IN_PROGRESS: 'secondary',
  PENDING_USER: 'warning',
  RESOLVED: 'success',
  CLOSED: 'default',
};

export const ROLE_LABELS: Record<string, string> = {
  REQUESTER: 'Requester',
  ANALYST: 'Support Analyst',
  TEAM_LEAD: 'Team Lead',
  ADMIN: 'Administrator',
};

export function fmtDuration(seconds: number): string {
  const neg = seconds < 0;
  let s = Math.abs(seconds);
  const d = Math.floor(s / 86400);
  s -= d * 86400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  const parts = d ? [`${d}d`, `${h}h`] : h ? [`${h}h`, `${m}m`] : [`${m}m`];
  return (neg ? '-' : '') + parts.join(' ');
}
