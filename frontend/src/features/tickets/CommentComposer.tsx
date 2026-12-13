import { Alert, Button, FormControlLabel, Stack, Switch, TextField } from '@mui/material';
import { useEffect, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { apiRequest, type Schemas } from '../../api/client';
import { FileUpload } from '../../components/FileUpload';
import { problemMessage } from '../../lib/problem';

interface Props {
  ticketId: string;
  staff: boolean;
  disabled?: boolean;
  /** Pre-filled text (e.g. an AI draft); the user must still click Send (FR-029). */
  draft?: { body: string; aiSuggestionId?: string } | null;
  onPosted: (c: Schemas['Comment']) => void;
}

/** Comment composer with attachments and an internal-note toggle for staff (FR-015). */
export function CommentComposer({ ticketId, staff, disabled, draft, onPosted }: Props) {
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [aiSuggestionId, setAiSuggestionId] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = body.trim().length > 0 || files.length > 0;

  useEffect(() => {
    if (draft) {
      setBody(draft.body);
      setAiSuggestionId(draft.aiSuggestionId);
    }
  }, [draft]);

  // Warn before leaving with unsaved content (edge case: session expiry / navigation).
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state === 'blocked') {
      if (window.confirm('You have an unsent comment. Leave this page and discard it?')) blocker.proceed();
      else blocker.reset();
    }
  }, [blocker]);
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const send = async () => {
    setError(null);
    setBusy(true);
    const fd = new FormData();
    fd.append('body', body);
    if (staff) fd.append('visibility', internal ? 'INTERNAL' : 'PUBLIC');
    if (aiSuggestionId) fd.append('aiSuggestionId', aiSuggestionId);
    files.forEach((f) => fd.append('files', f));
    try {
      const c = await apiRequest<Schemas['Comment']>(`/tickets/${ticketId}/comments`, { method: 'POST', body: fd });
      setBody('');
      setFiles([]);
      setInternal(false);
      setAiSuggestionId(undefined);
      onPosted(c);
    } catch (e) {
      setError(problemMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={1.5}>
      {error && <Alert severity="error">{error}</Alert>}
      <TextField
        label={internal ? 'Internal note (staff only)' : 'Add a comment'}
        multiline
        minRows={3}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        disabled={disabled || busy}
        sx={internal ? { '& .MuiOutlinedInput-root': { bgcolor: '#fff8e1' } } : undefined}
        slotProps={{ htmlInput: { maxLength: 20000 } }}
      />
      <FileUpload files={files} onChange={setFiles} onError={setError} disabled={disabled || busy} />
      <Stack direction="row" spacing={2} alignItems="center">
        <Button variant="contained" onClick={send} disabled={disabled || busy || !body.trim()}>
          {internal ? 'Add internal note' : 'Send'}
        </Button>
        {staff && (
          <FormControlLabel
            control={<Switch checked={internal} onChange={(e) => setInternal(e.target.checked)} />}
            label="Internal note"
          />
        )}
      </Stack>
    </Stack>
  );
}
