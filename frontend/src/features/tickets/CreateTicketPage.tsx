import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link as RouterLink } from 'react-router-dom';
import { z } from 'zod';
import { apiRequest } from '../../api/client';
import { FileUpload } from '../../components/FileUpload';
import { problemMessage } from '../../lib/problem';
import { useLookups, ticketKeys, type Ticket } from './hooks';

const schema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200, 'At most 200 characters'),
  description: z.string().trim().min(1, 'Description is required').max(20000, 'At most 20,000 characters'),
  categoryId: z.string().optional(),
  priorityCode: z.enum(['P1', 'P2', 'P3', 'P4']),
});
export type CreateTicketForm = z.infer<typeof schema>;

/** Raise a service request (FR-011). */
export function CreateTicketPage() {
  const { data: lookups } = useLookups();
  const qc = useQueryClient();
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Ticket | null>(null);
  const { register, handleSubmit, control, formState, reset } = useForm<CreateTicketForm>({
    resolver: zodResolver(schema),
    defaultValues: { title: '', description: '', categoryId: '', priorityCode: 'P3' },
  });

  const onSubmit = async (v: CreateTicketForm) => {
    setError(null);
    const fd = new FormData();
    fd.append('title', v.title);
    fd.append('description', v.description);
    fd.append('priorityCode', v.priorityCode);
    if (v.categoryId) fd.append('categoryId', v.categoryId);
    files.forEach((f) => fd.append('files', f));
    try {
      const ticket = await apiRequest<Ticket>('/tickets', { method: 'POST', body: fd });
      await qc.invalidateQueries({ queryKey: ticketKeys.all });
      setCreated(ticket);
      setFiles([]);
      reset();
    } catch (e) {
      setError(problemMessage(e));
    }
  };

  if (created) {
    return (
      <Paper sx={{ p: 3, maxWidth: 720 }}>
        <Alert severity="success" sx={{ mb: 2 }}>
          Request <strong>{created.reference}</strong> has been created. You'll be notified about updates.
        </Alert>
        <Stack direction="row" spacing={1}>
          <Button variant="contained" component={RouterLink} to={`/tickets/${created.reference}`}>
            View request
          </Button>
          <Button onClick={() => setCreated(null)}>Raise another</Button>
        </Stack>
      </Paper>
    );
  }

  return (
    <Paper sx={{ p: 3, maxWidth: 720 }}>
      <Typography variant="h5" component="h1" gutterBottom>
        New service request
      </Typography>
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="Title"
            {...register('title')}
            error={!!formState.errors.title}
            helperText={formState.errors.title?.message}
          />
          <TextField
            label="Description"
            multiline
            minRows={5}
            {...register('description')}
            error={!!formState.errors.description}
            helperText={formState.errors.description?.message ?? 'Describe the problem, what you expected, and any error messages.'}
          />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <Controller
              name="categoryId"
              control={control}
              render={({ field }) => (
                <TextField select label="Category" {...field} helperText="Optional — helps route your request">
                  <MenuItem value="">Not sure</MenuItem>
                  {lookups?.categories.map((c) => (
                    <MenuItem key={c.id} value={c.id}>
                      {c.name}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            />
            <Controller
              name="priorityCode"
              control={control}
              render={({ field }) => (
                <TextField select label="Priority" {...field}>
                  {(lookups?.priorities ?? [{ code: 'P3', name: 'Medium' }]).map((p) => (
                    <MenuItem key={p.code} value={p.code}>
                      {p.code} · {p.name}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            />
          </Stack>
          <FileUpload files={files} onChange={setFiles} onError={setError} disabled={formState.isSubmitting} />
          <Stack direction="row" spacing={1}>
            <Button type="submit" variant="contained" disabled={formState.isSubmitting}>
              Submit request
            </Button>
            <Button component={RouterLink} to="/tickets">
              Cancel
            </Button>
          </Stack>
        </Stack>
      </form>
    </Paper>
  );
}
