import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Stack, TextField } from '@mui/material';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { api, unwrap } from '../../api/client';
import { passwordSchema } from '../../lib/validation';
import { problemMessage } from '../../lib/problem';
import { AuthCard } from './AuthCard';

const schema = z
  .object({ newPassword: passwordSchema, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });
type Form = z.infer<typeof schema>;

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<Form>({ resolver: zodResolver(schema) });
  const token = params.get('token') ?? '';

  const onSubmit = async (v: Form) => {
    setError(null);
    try {
      unwrap(await api.POST('/auth/reset-password', { body: { token, newPassword: v.newPassword } }));
      navigate('/login?reset=1', { replace: true });
    } catch (e) {
      setError(problemMessage(e));
    }
  };

  return (
    <AuthCard title="Choose a new password">
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <Stack spacing={2}>
          {!token && <Alert severity="error">The reset link is missing its token.</Alert>}
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="New password"
            type="password"
            autoComplete="new-password"
            {...register('newPassword')}
            error={!!formState.errors.newPassword}
            helperText={formState.errors.newPassword?.message ?? 'At least 10 characters with letters and numbers'}
          />
          <TextField
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            {...register('confirm')}
            error={!!formState.errors.confirm}
            helperText={formState.errors.confirm?.message}
          />
          <Button type="submit" variant="contained" disabled={!token || formState.isSubmitting}>
            Change password
          </Button>
        </Stack>
      </form>
    </AuthCard>
  );
}
