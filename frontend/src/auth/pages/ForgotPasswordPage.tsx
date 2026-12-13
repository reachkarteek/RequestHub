import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Link, Stack, TextField } from '@mui/material';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link as RouterLink } from 'react-router-dom';
import { z } from 'zod';
import { api } from '../../api/client';
import { emailSchema } from '../../lib/validation';
import { AuthCard } from './AuthCard';

const schema = z.object({ email: emailSchema });

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const { register, handleSubmit, formState } = useForm<{ email: string }>({ resolver: zodResolver(schema) });

  const onSubmit = async (v: { email: string }) => {
    await api.POST('/auth/forgot-password', { body: v });
    setSent(true);
  };

  return (
    <AuthCard title="Reset your password" subtitle="We'll email you a link to choose a new password.">
      {sent ? (
        <Alert severity="info">If an account exists for that address, a reset link has been sent. It expires in 1 hour.</Alert>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <Stack spacing={2}>
            <TextField
              label="Email"
              type="email"
              {...register('email')}
              error={!!formState.errors.email}
              helperText={formState.errors.email?.message}
            />
            <Button type="submit" variant="contained" disabled={formState.isSubmitting}>
              Send reset link
            </Button>
          </Stack>
        </form>
      )}
      <Link component={RouterLink} to="/login" sx={{ display: 'block', mt: 2 }}>
        Back to sign in
      </Link>
    </AuthCard>
  );
}
