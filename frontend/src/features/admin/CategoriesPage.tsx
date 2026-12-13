import AddIcon from '@mui/icons-material/Add';
import {
  Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Paper, Stack,
  Switch, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, unwrap, type Schemas } from '../../api/client';
import { useNotifier } from '../../lib/notifier';

type Category = Schemas['Category'];

function CategoryDialog({ category, teams, onClose }: { category: Category | 'new'; teams: Schemas['Team'][]; onClose: () => void }) {
  const qc = useQueryClient();
  const { notify, notifyError } = useNotifier();
  const isNew = category === 'new';
  const [name, setName] = useState(isNew ? '' : (category.name ?? ''));
  const [teamId, setTeamId] = useState(isNew ? (teams[0]?.id ?? '') : (category.teamId ?? ''));
  const [active, setActive] = useState(isNew ? true : category.active !== false);
  const save = async () => {
    try {
      const body = { name, teamId, active };
      if (isNew) unwrap(await api.POST('/admin/categories', { body }));
      else unwrap(await api.PATCH('/admin/categories/{categoryId}', { params: { path: { categoryId: category.id! } }, body }));
      notify('Category saved', 'success');
      void qc.invalidateQueries({ queryKey: ['admin-categories'] });
      void qc.invalidateQueries({ queryKey: ['lookups'] });
      onClose();
    } catch (e) {
      notifyError(e);
    }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{isNew ? 'New category' : 'Edit category'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} slotProps={{ htmlInput: { maxLength: 80 } }} />
          <TextField select label="Owning team (routes tickets)" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            {teams.map((t) => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
          </TextField>
          <FormControlLabel control={<Switch checked={active} onChange={(e) => setActive(e.target.checked)} />} label="Active (selectable for new tickets)" />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={!name.trim() || !teamId}>Save</Button>
      </DialogActions>
    </Dialog>
  );
}

/** Categories (FR-031). */
export function CategoriesPage() {
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const { data } = useQuery({ queryKey: ['admin-categories'], queryFn: async () => unwrap(await api.GET('/admin/categories')) });
  const { data: teams = [] } = useQuery({ queryKey: ['admin-teams'], queryFn: async () => unwrap(await api.GET('/admin/teams')) });
  const teamName = (id?: string) => teams.find((t) => t.id === id)?.name ?? '—';
  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="h5" component="h1">Categories</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing('new')} disabled={!teams.length}>New category</Button>
      </Stack>
      <TableContainer component={Paper}>
        <Table>
          <TableHead>
            <TableRow><TableCell>Name</TableCell><TableCell>Team</TableCell><TableCell>Status</TableCell><TableCell /></TableRow>
          </TableHead>
          <TableBody>
            {data?.map((c) => (
              <TableRow key={c.id}>
                <TableCell>{c.name}</TableCell>
                <TableCell>{teamName(c.teamId)}</TableCell>
                <TableCell><Chip size="small" label={c.active ? 'Active' : 'Inactive'} color={c.active ? 'success' : 'default'} /></TableCell>
                <TableCell align="right"><Button size="small" onClick={() => setEditing(c)}>Edit</Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      {editing && <CategoryDialog category={editing} teams={teams} onClose={() => setEditing(null)} />}
    </Stack>
  );
}
