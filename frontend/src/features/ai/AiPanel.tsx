import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import {
  Alert, Box, Button, Chip, CircularProgress, Divider, Link, List, ListItemButton, ListItemText, MenuItem,
  Stack, TextField, Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { api, unwrap, type Schemas } from '../../api/client';
import { useNotifier } from '../../lib/notifier';
import { useLookups } from '../tickets/hooks';

type Ticket = Schemas['TicketDetail'];
type Suggestion = Schemas['AiSuggestion'];

const SENTIMENT_COLOR: Record<string, 'success' | 'default' | 'error'> = {
  positive: 'success',
  neutral: 'default',
  negative: 'error',
};

/**
 * Advisory AI side panel for staff (FR-027–FR-029). Nothing is applied or sent without an explicit
 * click; when AI is unavailable the panel says so and everything else keeps working (FR-030).
 */
export function AiPanel({ ticket, onDraft, onApplied }: {
  ticket: Ticket;
  onDraft: (d: { body: string; aiSuggestionId?: string }) => void;
  onApplied: () => void;
}) {
  const qc = useQueryClient();
  const { notify, notifyError } = useNotifier();
  const { data: lookups } = useLookups();
  const [changing, setChanging] = useState(false);
  const [chosen, setChosen] = useState('');
  const key = ['ai', ticket.id];

  const { data, isLoading } = useQuery({
    queryKey: key,
    queryFn: async () =>
      unwrap(await api.GET('/tickets/{ticketId}/ai/suggestions', { params: { path: { ticketId: ticket.id! } } })),
  });
  const { data: similar } = useQuery({
    queryKey: ['ai-similar', ticket.id],
    enabled: !!data?.aiAvailable,
    queryFn: async () =>
      unwrap(await api.GET('/tickets/{ticketId}/ai/similar', { params: { path: { ticketId: ticket.id! } } })),
  });

  const review = useMutation({
    mutationFn: async (v: { id: string; outcome: 'ACCEPTED' | 'EDITED' | 'IGNORED'; editedValue?: string }) =>
      unwrap(await api.POST('/ai/suggestions/{suggestionId}/review', {
        params: { path: { suggestionId: v.id } },
        body: { outcome: v.outcome, editedValue: v.editedValue },
      })),
    onSuccess: (_d, v) => {
      notify(v.outcome === 'IGNORED' ? 'Suggestion dismissed' : 'Category updated', 'success');
      setChanging(false);
      void qc.invalidateQueries({ queryKey: key });
      onApplied();
    },
    onError: notifyError,
  });

  const draft = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/tickets/{ticketId}/ai/reply-draft', { params: { path: { ticketId: ticket.id! } } })),
    onSuccess: (s) => {
      onDraft({ body: String((s.content as { draft?: string }).draft ?? ''), aiSuggestionId: s.id });
      notify('Draft added to the reply box — review it before sending.', 'info');
    },
    onError: notifyError,
  });

  const byType = (type: Suggestion['type']) => data?.suggestions?.find((s) => s.type === type);
  const category = byType('CATEGORY');
  const summary = byType('SUMMARY');
  const sentiment = byType('SENTIMENT');
  const catContent = (category?.content ?? {}) as { categoryId?: string; confidence?: number };
  const catName = lookups?.categories.find((c) => c.id === catContent.categoryId)?.name;

  return (
    <Stack spacing={1.5} aria-label="AI assistance">
      <Stack direction="row" spacing={1} alignItems="center">
        <AutoAwesomeIcon color="secondary" fontSize="small" />
        <Typography variant="subtitle1">AI assistance</Typography>
      </Stack>
      {isLoading && <CircularProgress size={20} />}
      {data && !data.aiAvailable && <Alert severity="info">Suggestions unavailable</Alert>}

      {data?.aiAvailable && (
        <>
          {category && category.outcome === 'PENDING' && catName && (
            <Box>
              <Typography variant="caption" color="text.secondary">Suggested category</Typography>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ my: 0.5 }}>
                <Chip label={catName} color="secondary" variant="outlined" />
                <Typography variant="body2" color="text.secondary">
                  {Math.round((catContent.confidence ?? 0) * 100)}% confidence
                </Typography>
              </Stack>
              {changing ? (
                <Stack direction="row" spacing={1}>
                  <TextField select label="Category" value={chosen} onChange={(e) => setChosen(e.target.value)} sx={{ minWidth: 160 }}>
                    {lookups?.categories.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
                  </TextField>
                  <Button disabled={!chosen} onClick={() => review.mutate({ id: category.id!, outcome: 'EDITED', editedValue: chosen })}>Apply</Button>
                </Stack>
              ) : (
                <Stack direction="row" spacing={1}>
                  <Button size="small" variant="contained" onClick={() => review.mutate({ id: category.id!, outcome: 'ACCEPTED' })} disabled={review.isPending}>
                    Accept
                  </Button>
                  <Button size="small" onClick={() => setChanging(true)}>Change</Button>
                  <Button size="small" onClick={() => review.mutate({ id: category.id!, outcome: 'IGNORED' })}>Ignore</Button>
                </Stack>
              )}
            </Box>
          )}

          {sentiment && (
            <Box>
              <Typography variant="caption" color="text.secondary">Requester sentiment</Typography>
              <Box>
                <Chip size="small" label={String((sentiment.content as { label?: string }).label)} color={SENTIMENT_COLOR[String((sentiment.content as { label?: string }).label)] ?? 'default'} />
              </Box>
            </Box>
          )}

          {summary && (
            <Box>
              <Typography variant="caption" color="text.secondary">Summary</Typography>
              <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{String((summary.content as { summary?: string }).summary)}</Typography>
            </Box>
          )}

          <Button variant="outlined" startIcon={<AutoAwesomeIcon />} onClick={() => draft.mutate()} disabled={draft.isPending || ticket.status === 'CLOSED'}>
            {draft.isPending ? 'Drafting…' : 'Draft reply'}
          </Button>

          <Divider />
          <Typography variant="caption" color="text.secondary">Similar resolved tickets</Typography>
          {similar?.length ? (
            <List dense disablePadding>
              {similar.map((s) => (
                <ListItemButton key={s.id} component={RouterLink} to={`/tickets/${s.reference}`}>
                  <ListItemText primary={s.title} secondary={s.reference} />
                </ListItemButton>
              ))}
            </List>
          ) : (
            <Typography variant="body2" color="text.secondary">None found.</Typography>
          )}
          <Link variant="caption" color="text.secondary" underline="none">AI output is advisory — review before acting.</Link>
        </>
      )}
    </Stack>
  );
}
