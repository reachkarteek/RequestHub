import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import { Box, Chip, CircularProgress, List, ListItem, ListItemText, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap, type Schemas } from '../../api/client';
import { fmtDateTime, STATUS_LABELS } from '../../lib/format';

type Event = Schemas['TimelineEvent'];
type Detail = { before?: Record<string, unknown>; after?: Record<string, unknown> };

function describe(e: Event): string {
  const d = (e.details ?? {}) as Detail;
  const after = d.after ?? {};
  switch (e.action) {
    case 'ticket.created':
      return `Created ticket ${after.reference ?? ''}`;
    case 'ticket.status_changed':
      return `Status: ${STATUS_LABELS[String(d.before?.status)] ?? d.before?.status} → ${STATUS_LABELS[String(after.status)] ?? after.status}`;
    case 'ticket.assigned':
      return d.before?.assignee ? `Reassigned from ${d.before.assignee} to ${after.assignee}` : `Assigned to ${after.assignee}`;
    case 'ticket.updated':
      return `Updated ${Object.keys(after).join(', ')}`;
    case 'comment.added':
      return after.visibility === 'INTERNAL' ? 'Added an internal note' : 'Added a comment';
    case 'ticket.needs_reassignment':
      return 'Flagged for reassignment (assignee deactivated)';
    case 'access.denied':
      return 'Access denied';
    default:
      return e.action ?? '';
  }
}

/** Ticket history from the audit log (US2). AI-originated changes are labelled (FR-032). */
export function Timeline({ ticketId }: { ticketId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['timeline', ticketId],
    queryFn: async () => unwrap(await api.GET('/tickets/{ticketId}/timeline', { params: { path: { ticketId } } })),
  });
  if (isLoading) return <CircularProgress size={24} />;
  if (!data?.length) return <Typography color="text.secondary">No history yet.</Typography>;
  return (
    <List dense disablePadding>
      {data.map((e, i) => (
        <ListItem key={i} divider disableGutters>
          <ListItemText
            primary={
              <Box component="span" sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                {describe(e)}
                {e.source === 'AI_SUGGESTED' && (
                  <Chip
                    size="small"
                    icon={<AutoAwesomeIcon />}
                    label={`AI-suggested, accepted by ${e.actor?.displayName ?? 'staff'}`}
                    color="secondary"
                    variant="outlined"
                  />
                )}
                {e.source === 'EMAIL' && <Chip size="small" label="via email" variant="outlined" />}
              </Box>
            }
            secondary={`${fmtDateTime(e.at)} · ${e.actor?.displayName ?? 'System'}`}
          />
        </ListItem>
      ))}
    </List>
  );
}
