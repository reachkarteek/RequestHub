import { Alert, Button, CircularProgress, Link, Stack, TextField } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { api, unwrap } from '../../api/client';
import { problemMessage } from '../../lib/problem';
import { AuthCard } from './AuthCard';

type State = 'verifying' | 'ok' | 'failed';

/** Confirms the email token; offers "Send a new link" when it has expired (FR-003). */
export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [state, setState] = useState<State>(token ? 'verifying' : 'failed');
  const [error, setError] = useState<string | null>(token ? null : 'The confirmation link is missing its token.');
  const [email, setEmail] = useState('');
  const [resent, setResent] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    if (!token || ran.current) return;
    ran.current = true;
    api
      .POST('/auth/verify-email', { body: { token } })
      .then((r) => {
        unwrap(r);
        setState('ok');
      })
      .catch((e) => {
        setError(problemMessage(e));
        setState('failed');
      });
  }, [token]);

  const resend = async () => {
    await api.POST('/auth/resend-verification', { body: { email } });
    setResent(true);
  };

  return (
    <AuthCard title="Confirm your email">
      {state === 'verifying' && <CircularProgress aria-label="Verifying" />}
      {state === 'ok' && (
        <Stack spacing={2}>
          <Alert severity="success">Your email is confirmed and your account is active.</Alert>
          <Button component={RouterLink} to="/login?verified=1" variant="contained">
            Sign in
          </Button>
        </Stack>
      )}
      {state === 'failed' && (
        <Stack spacing={2}>
          <Alert severity="warning">{error ?? 'This link is invalid or has expired.'}</Alert>
          {resent ? (
            <Alert severity="info">If the account is awaiting confirmation, a new link has been sent.</Alert>
          ) : (
            <>
              <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Button variant="contained" onClick={resend} disabled={!email}>
                Send a new link
              </Button>
            </>
          )}
          <Link component={RouterLink} to="/login">
            Back to sign in
          </Link>
        </Stack>
      )}
    </AuthCard>
  );
}
