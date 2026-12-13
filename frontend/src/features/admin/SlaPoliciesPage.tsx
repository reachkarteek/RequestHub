import AddIcon from '@mui/icons-material/Add';
import {
  Alert, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  FormGroup, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField,
  Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, unwrap, type Schemas } from '../../api/client';
import { problemMessage } from '../../lib/problem';
import { useNotifier } from '../../lib/notifier';

type Policy = Schemas['SlaPolicy'];
type Target = Policy['targets'][number];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const fmtMin = (m: number) => (m % 60 === 0 ? `${m / 60}h` : `${m}m`);

function PolicyEditor({ initial, onClose }: { initial: Policy; onClose: () => void }) {
  const qc = useQueryClient();
  const { notify } = useNotifier();
  const [p, setP] = useState<Policy>({ ...initial, name: `${initial.name} (copy)` });
  const [holidays, setHolidays] = useState((initial.holidays ?? []).join(', '));
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/admin/sla-policies', {
          body: {
            ...p,
            holidays: holidays.split(/[,\s]+/).filter(Boolean),
          },
        }),
      ),
    onSuccess: () => {
      notify('Policy saved (inactive). Activate it to apply to new tickets.', 'success');
      void qc.invalidateQueries({ queryKey: ['sla-policies'] });
      onClose();
    },
    onError: (e) => setError(problemMessage(e)),
  });

  const setTarget = (i: number, patch: Partial<Target>) =>
    setP({ ...p, targets: p.targets.map((t, j) => (i === j ? { ...t, ...patch } : t)) });

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>New SLA policy version</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField label="Name" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} />
            <TextField label="Time zone (IANA)" value={p.timeZone} onChange={(e) => setP({ ...p, timeZone: e.target.value })} />
          </Stack>
          <FormGroup row aria-label="Business days">
            {DAYS.map((d, i) => (
              <FormControlLabel
                key={d}
                label={d}
                control={
                  <Checkbox
                    checked={p.businessDays.includes(i + 1)}
                    onChange={(e) =>
                      setP({
                        ...p,
                        businessDays: e.target.checked
                          ? [...p.businessDays, i + 1].sort()
                          : p.businessDays.filter((x) => x !== i + 1),
                      })
                    }
                  />
                }
              />
            ))}
          </FormGroup>
          <Stack direction="row" spacing={2}>
            <TextField label="Business start" type="time" value={p.businessStart} onChange={(e) => setP({ ...p, businessStart: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Business end" type="time" value={p.businessEnd} onChange={(e) => setP({ ...p, businessEnd: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
          </Stack>
          <TextField
            label="Holidays (YYYY-MM-DD, comma separated)"
            value={holidays}
            onChange={(e) => setHolidays(e.target.value)}
          />
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Priority</TableCell>
                  <TableCell>Response (min)</TableCell>
                  <TableCell>Resolution (min)</TableCell>
                  <TableCell>24×7</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {p.targets.map((t, i) => (
                  <TableRow key={t.priorityCode}>
                    <TableCell>{t.priorityCode}</TableCell>
                    <TableCell>
                      <TextField type="number" value={t.responseMinutes} onChange={(e) => setTarget(i, { responseMinutes: Number(e.target.value) })} slotProps={{ htmlInput: { min: 1, 'aria-label': `${t.priorityCode} response minutes` } }} />
                    </TableCell>
                    <TableCell>
                      <TextField type="number" value={t.resolutionMinutes} onChange={(e) => setTarget(i, { resolutionMinutes: Number(e.target.value) })} slotProps={{ htmlInput: { min: 1, 'aria-label': `${t.priorityCode} resolution minutes` } }} />
                    </TableCell>
                    <TableCell>
                      <Checkbox checked={!!t.calendarHours} onChange={(e) => setTarget(i, { calendarHours: e.target.checked })} slotProps={{ input: { 'aria-label': `${t.priorityCode} 24x7` } }} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          <Typography variant="caption" color="text.secondary">
            Minutes are business minutes unless 24×7 is ticked. Existing tickets keep the targets assigned when they were created.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={() => save.mutate()} disabled={save.isPending}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** SLA policy versions (FR-018). */
export function SlaPoliciesPage() {
  const qc = useQueryClient();
  const { notify, notifyError } = useNotifier();
  const [editing, setEditing] = useState<Policy | null>(null);
  const { data } = useQuery({
    queryKey: ['sla-policies'],
    queryFn: async () => unwrap(await api.GET('/admin/sla-policies')),
  });
  const activate = useMutation({
    mutationFn: async (id: string) =>
      unwrap(await api.POST('/admin/sla-policies/{policyId}/activate', { params: { path: { policyId: id } } })),
    onSuccess: () => {
      notify('Policy activated for new tickets', 'success');
      void qc.invalidateQueries({ queryKey: ['sla-policies'] });
    },
    onError: notifyError,
  });
  const active = data?.find((p) => p.isActive);

  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="h5" component="h1">
          SLA policies
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} disabled={!active} onClick={() => active && setEditing(active)}>
          New version
        </Button>
      </Stack>
      {data?.map((p) => (
        <Paper key={p.id} sx={{ p: 2 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="h6">{p.name}</Typography>
            {p.isActive ? <Chip color="success" size="small" label="Active" /> : (
              <Button size="small" onClick={() => activate.mutate(p.id!)} disabled={activate.isPending}>
                Activate
              </Button>
            )}
            <Button size="small" onClick={() => setEditing(p)}>
              Copy as new version
            </Button>
          </Stack>
          <Typography color="text.secondary" variant="body2">
            {p.businessDays.map((d) => DAYS[d - 1]).join(', ')} · {p.businessStart}–{p.businessEnd} · {p.timeZone}
            {p.holidays?.length ? ` · ${p.holidays.length} holiday(s)` : ''}
          </Typography>
          <TableContainer>
            <Table size="small" sx={{ mt: 1, maxWidth: 560 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Priority</TableCell>
                  <TableCell>Response</TableCell>
                  <TableCell>Resolution</TableCell>
                  <TableCell>Hours</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {p.targets.map((t) => (
                  <TableRow key={t.priorityCode}>
                    <TableCell>{t.priorityCode}</TableCell>
                    <TableCell>{fmtMin(t.responseMinutes)}</TableCell>
                    <TableCell>{fmtMin(t.resolutionMinutes)}</TableCell>
                    <TableCell>{t.calendarHours ? '24×7' : 'Business'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      ))}
      {editing && <PolicyEditor initial={editing} onClose={() => setEditing(null)} />}
    </Stack>
  );
}
