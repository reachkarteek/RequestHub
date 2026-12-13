import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Stack, TextField } from '@mui/material';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { apiRequest, apiUrl, type Schemas } from '../../api/client';
import { passwordSchema } from '../../lib/validation';
import { problemMessage } from '../../lib/problem';
import { useAuth } from '../AuthProvider';
import { AuthCard } from './AuthCard';

const schema = z
  .object({ currentPassword: z.string().min(1, 'Required'), newPassword: passwordSchema, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });
type Form = z.infer<typeof schema>;

/** Used voluntarily and for the forced first-sign-in change (FR-006). */
export function ChangePasswordPage() {
  const { user, setSession } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<Form>({ resolver: zodResolver(schema) });

  const onSubmit = async (v: Form) => {
    setError(null);
    try {
      await apiRequest('/me/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: v.currentPassword, newPassword: v.newPassword }),
      });
      // Other sessions are revoked; pick up the fresh session cookie.
      const res = await fetch(apiUrl('/auth/refresh'), {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      const auth = (await res.json()) as Schemas['AuthResponse'];
      setSession(auth.accessToken, auth.user);
      navigate('/', { replace: true });
    } catch (e) {
      setError(problemMessage(e));
    }
  };

  return (
    <AuthCard
      title="Change your password"
      subtitle={user?.mustChangePassword ? 'You must set a new password before continuing.' : undefined}
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="Current password"
            type="password"
            autoComplete="current-password"
            {...register('currentPassword')}
            error={!!formState.errors.currentPassword}
            helperText={formState.errors.currentPassword?.message}
          />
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
          <Button type="submit" variant="contained" disabled={formState.isSubmitting}>
            Change password
          </Button>
        </Stack>
      </form>
    </AuthCard>
  );
}
