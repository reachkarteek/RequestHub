import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Link, Stack, TextField } from '@mui/material';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link as RouterLink, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { useAuth } from '../AuthProvider';
import { emailSchema } from '../../lib/validation';
import { problemMessage } from '../../lib/problem';
import { AuthCard } from './AuthCard';

const schema = z.object({ email: emailSchema, password: z.string().min(1, 'Password is required') });
type Form = z.infer<typeof schema>;

export function LoginPage() {
  const { login, status, user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<Form>({ resolver: zodResolver(schema) });
  const next = params.get('next') || '/';

  if (status === 'authenticated' && user) return <Navigate to={next} replace />;

  const onSubmit = async (v: Form) => {
    setError(null);
    try {
      const u = await login(v.email, v.password);
      navigate(u.mustChangePassword ? '/change-password' : next, { replace: true });
    } catch (e) {
      setError(problemMessage(e));
    }
  };

  return (
    <AuthCard title="Welcome back" subtitle="Sign in to your RequestHub account.">
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <Stack spacing={2}>
          {params.get('verified') && <Alert severity="success">Email confirmed — you can sign in now.</Alert>}
          {params.get('reset') && <Alert severity="success">Password changed — sign in with your new password.</Alert>}
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            autoFocus
            {...register('email')}
            error={!!formState.errors.email}
            helperText={formState.errors.email?.message}
          />
          <TextField
            label="Password"
            type="password"
            autoComplete="current-password"
            {...register('password')}
            error={!!formState.errors.password}
            helperText={formState.errors.password?.message}
          />
          <Button type="submit" variant="contained" disabled={formState.isSubmitting}>
            Sign in
          </Button>
          <Stack direction="row" justifyContent="space-between">
            <Link component={RouterLink} to="/forgot-password">
              Forgot password?
            </Link>
            <Link component={RouterLink} to="/register">
              Create an account
            </Link>
          </Stack>
        </Stack>
      </form>
    </AuthCard>
  );
}
