import { Alert, Button, Divider, FormControlLabel, Paper, Stack, Switch, TextField, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { api, unwrap } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { ROLE_LABELS } from '../../lib/format';
import { useNotifier } from '../../lib/notifier';

const OPTIONAL = [
  { key: 'ticket.created', label: 'A request I raised is created' },
  { key: 'ticket.assigned', label: 'A ticket is assigned to me' },
  { key: 'ticket.status_changed', label: 'The status of my request changes' },
  { key: 'comment.public_added', label: 'A new comment is added' },
];

/** Display name and notification preferences (FR-023). Essential emails cannot be disabled. */
export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const { notify, notifyError } = useNotifier();
  const [name, setName] = useState(user?.displayName ?? '');
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(user?.displayName ?? '');
    setPrefs((user?.notificationPrefs as Record<string, boolean>) ?? {});
  }, [user]);

  const save = async () => {
    setSaving(true);
    try {
      unwrap(await api.PATCH('/me', { body: { displayName: name, notificationPrefs: prefs } }));
      await refreshUser();
      notify('Profile saved', 'success');
    } catch (e) {
      notifyError(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Paper sx={{ p: 3, maxWidth: 640 }}>
      <Typography variant="h5" component="h1" gutterBottom>
        Profile
      </Typography>
      <Stack spacing={2}>
        <Typography color="text.secondary">
          {user?.email} · {ROLE_LABELS[user?.role ?? ''] ?? user?.role}
          {user?.team ? ` · ${user.team.name}` : ''}
        </Typography>
        <TextField label="Display name" value={name} onChange={(e) => setName(e.target.value)} slotProps={{ htmlInput: { maxLength: 100 } }} />
        <Divider />
        <Typography variant="subtitle1">Email notifications</Typography>
        <Alert severity="info" variant="outlined">
          Account emails (verification, password reset) and SLA alerts are always sent.
        </Alert>
        {OPTIONAL.map((o) => (
          <FormControlLabel
            key={o.key}
            control={
              <Switch
                checked={prefs[o.key] !== false}
                onChange={(e) => setPrefs((p) => ({ ...p, [o.key]: e.target.checked }))}
              />
            }
            label={o.label}
          />
        ))}
        <Stack direction="row" spacing={1}>
          <Button variant="contained" onClick={save} disabled={saving || !name.trim()}>
            Save
          </Button>
          <Button component={RouterLink} to="/change-password">
            Change password
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
}
