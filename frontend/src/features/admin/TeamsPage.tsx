import AddIcon from '@mui/icons-material/Add';
import {
  Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Paper, Stack, Switch,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, unwrap, type Schemas } from '../../api/client';
import { useNotifier } from '../../lib/notifier';

type Team = Schemas['Team'];

function TeamDialog({ team, onClose }: { team: Team | 'new'; onClose: () => void }) {
  const qc = useQueryClient();
  const { notify, notifyError } = useNotifier();
  const isNew = team === 'new';
  const [name, setName] = useState(isNew ? '' : (team.name ?? ''));
  const [description, setDescription] = useState(isNew ? '' : (team.description ?? ''));
  const [active, setActive] = useState(isNew ? true : team.active !== false);
  const save = async () => {
    try {
      const body = { name, description: description || undefined, active };
      if (isNew) unwrap(await api.POST('/admin/teams', { body }));
      else unwrap(await api.PATCH('/admin/teams/{teamId}', { params: { path: { teamId: team.id! } }, body }));
      notify('Team saved', 'success');
      void qc.invalidateQueries({ queryKey: ['admin-teams'] });
      void qc.invalidateQueries({ queryKey: ['lookups'] });
      onClose();
    } catch (e) {
      notifyError(e);
    }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{isNew ? 'New team' : 'Edit team'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} slotProps={{ htmlInput: { maxLength: 80 } }} />
          <TextField label="Description" value={description} onChange={(e) => setDescription(e.target.value)} multiline minRows={2} />
          <FormControlLabel control={<Switch checked={active} onChange={(e) => setActive(e.target.checked)} />} label="Active" />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={!name.trim()}>Save</Button>
      </DialogActions>
    </Dialog>
  );
}

/** Teams (FR-031). */
export function TeamsPage() {
  const [editing, setEditing] = useState<Team | 'new' | null>(null);
  const { data } = useQuery({ queryKey: ['admin-teams'], queryFn: async () => unwrap(await api.GET('/admin/teams')) });
  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="h5" component="h1">Teams</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing('new')}>New team</Button>
      </Stack>
      <TableContainer component={Paper}>
        <Table>
          <TableHead>
            <TableRow><TableCell>Name</TableCell><TableCell>Description</TableCell><TableCell>Status</TableCell><TableCell /></TableRow>
          </TableHead>
          <TableBody>
            {data?.map((t) => (
              <TableRow key={t.id}>
                <TableCell>{t.name}</TableCell>
                <TableCell>{t.description ?? '—'}</TableCell>
                <TableCell><Chip size="small" label={t.active ? 'Active' : 'Inactive'} color={t.active ? 'success' : 'default'} /></TableCell>
                <TableCell align="right"><Button size="small" onClick={() => setEditing(t)}>Edit</Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      {editing && <TeamDialog team={editing} onClose={() => setEditing(null)} />}
    </Stack>
  );
}
