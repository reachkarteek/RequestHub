import {
  Alert, Button, FormControlLabel, MenuItem, Paper, Slider, Stack, Switch, TextField, Typography,
} from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, unwrap, type Schemas } from '../../api/client';
import { useNotifier } from '../../lib/notifier';
import { useLookups } from '../tickets/hooks';

type Settings = Schemas['Settings'];

/** System settings (FR-031): default team, auto-close, at-risk threshold, AI on/off. */
export function SettingsPage() {
  const qc = useQueryClient();
  const { notify, notifyError } = useNotifier();
  const { data: lookups } = useLookups();
  const { data } = useQuery({ queryKey: ['admin-settings'], queryFn: async () => unwrap(await api.GET('/admin/settings')) });
  const [s, setS] = useState<Settings>({});
  useEffect(() => data && setS(data), [data]);

  const save = async () => {
    try {
      setS(unwrap(await api.PATCH('/admin/settings', { body: s })));
      notify('Settings saved', 'success');
      void qc.invalidateQueries({ queryKey: ['admin-settings'] });
    } catch (e) {
      notifyError(e);
    }
  };

  return (
    <Paper sx={{ p: 3, maxWidth: 640 }}>
      <Typography variant="h5" component="h1" gutterBottom>Settings</Typography>
      <Stack spacing={3}>
        <TextField
          select
          label="Default team for uncategorized tickets"
          value={s.defaultTeamId ?? ''}
          onChange={(e) => setS({ ...s, defaultTeamId: e.target.value })}
          helperText="Email tickets and requests without a category are routed here."
        >
          {lookups?.teams.map((t) => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
        </TextField>
        <TextField
          type="number"
          label="Auto-close resolved tickets after (business days)"
          value={s.autoCloseBusinessDays ?? 5}
          onChange={(e) => setS({ ...s, autoCloseBusinessDays: Number(e.target.value) })}
          slotProps={{ htmlInput: { min: 1, max: 60 } }}
        />
        <div>
          <Typography id="threshold-label" gutterBottom>
            SLA "at risk" when less than {Math.round((s.slaAtRiskThreshold ?? 0.2) * 100)}% of the target time remains
          </Typography>
          <Slider
            aria-labelledby="threshold-label"
            min={5}
            max={90}
            step={5}
            value={Math.round((s.slaAtRiskThreshold ?? 0.2) * 100)}
            onChange={(_, v) => setS({ ...s, slaAtRiskThreshold: (v as number) / 100 })}
            valueLabelDisplay="auto"
          />
        </div>
        <FormControlLabel
          control={<Switch checked={s.aiEnabled !== false} onChange={(e) => setS({ ...s, aiEnabled: e.target.checked })} />}
          label="AI assistance (category suggestions, summaries, reply drafts)"
        />
        <Alert severity="info" variant="outlined">
          With AI switched off, all ticket functions keep working; AI panels show "Suggestions unavailable".
        </Alert>
        <TextField label="Support mailbox" value={s.supportAddress ?? ''} onChange={(e) => setS({ ...s, supportAddress: e.target.value })} />
        <Button variant="contained" onClick={save} sx={{ alignSelf: 'flex-start' }}>Save settings</Button>
      </Stack>
    </Paper>
  );
}
