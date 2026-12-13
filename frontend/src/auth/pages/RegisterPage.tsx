import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Link, Stack, TextField } from '@mui/material';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link as RouterLink } from 'react-router-dom';
import { z } from 'zod';
import { api, unwrap } from '../../api/client';
import { emailSchema, passwordSchema } from '../../lib/validation';
import { problemMessage } from '../../lib/problem';
import { AuthCard } from './AuthCard';

const schema = z
  .object({
    displayName: z.string().trim().min(1, 'Name is required').max(100),
    email: emailSchema,
    password: passwordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });
type Form = z.infer<typeof schema>;

export function RegisterPage() {
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<Form>({ resolver: zodResolver(schema) });

  const onSubmit = async (v: Form) => {
    setError(null);
    try {
      unwrap(
        await api.POST('/auth/register', {
          body: { email: v.email, displayName: v.displayName, password: v.password },
        }),
      );
      setDone(v.email);
    } catch (e) {
      setError(problemMessage(e));
    }
  };

  if (done) {
    return (
      <AuthCard title="Check your email">
        <Alert severity="success" sx={{ mb: 2 }}>
          We sent a confirmation link to <strong>{done}</strong>. Open it within 24 hours to activate your account.
        </Alert>
        <Link component={RouterLink} to="/login">
          Back to sign in
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Create an account" subtitle="Register to raise and track service requests.">
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="Full name"
            autoComplete="name"
            {...register('displayName')}
            error={!!formState.errors.displayName}
            helperText={formState.errors.displayName?.message}
          />
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            {...register('email')}
            error={!!formState.errors.email}
            helperText={formState.errors.email?.message}
          />
          <TextField
            label="Password"
            type="password"
            autoComplete="new-password"
            {...register('password')}
            error={!!formState.errors.password}
            helperText={formState.errors.password?.message ?? 'At least 10 characters with letters and numbers'}
          />
          <TextField
            label="Confirm password"
            type="password"
            autoComplete="new-password"
            {...register('confirm')}
            error={!!formState.errors.confirm}
            helperText={formState.errors.confirm?.message}
          />
          <Button type="submit" variant="contained" disabled={formState.isSubmitting}>
            Register
          </Button>
          <Link component={RouterLink} to="/login">
            Already have an account? Sign in
          </Link>
        </Stack>
      </form>
    </AuthCard>
  );
}
