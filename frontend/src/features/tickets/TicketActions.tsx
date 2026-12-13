import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField,
} from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, unwrap, type Schemas } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { ApiError } from '../../lib/problem';
import { useNotifier } from '../../lib/notifier';
import { useLookups } from './hooks';

type Ticket = Schemas['TicketDetail'];
type Action = Schemas['TransitionAction'];

const LABELS: Record<Action, { staff: string; requester?: string; needsComment?: boolean; color?: 'success' | 'warning' }> = {
  start: { staff: 'Start work' },
  request_info: { staff: 'Request info', needsComment: true, color: 'warning' },
  resume: { staff: 'Resume' },
  resolve: { staff: 'Resolve', needsComment: true, color: 'success' },
  close: { staff: 'Close', requester: 'Confirm resolved', color: 'success' },
  reopen: { staff: 'Reopen', requester: 'Still an issue', color: 'warning' },
};

const REASSIGNABLE = ['ASSIGNED', 'IN_PROGRESS', 'PENDING_USER'];

/**
 * Action bar driven by the server's `allowedActions` (the API enforces the state machine),
 * plus assignment and category/priority edits for staff (US2).
 */
export function TicketActions({ ticket, onChanged }: { ticket: Ticket; onChanged: () => void }) {
  const { user } = useAuth();
  const { notifyError, notify } = useNotifier();
  const { data: lookups } = useLookups();
  const [dialog, setDialog] = useState<Action | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const isRequester = user?.role === 'REQUESTER';
  const isLead = user?.role === 'TEAM_LEAD' && user.team?.id === ticket.team?.id;
  const isAdmin = user?.role === 'ADMIN';
  const canAssignOthers = (isLead || isAdmin) && (ticket.status === 'NEW' || REASSIGNABLE.includes(ticket.status!));
  const canSelfAssign =
    user?.role === 'ANALYST' && ticket.status === 'NEW' && !ticket.assignee && user.team?.id === ticket.team?.id;

  const { data: assignees } = useQuery({
    queryKey: ['assignees', ticket.team?.id],
    enabled: canAssignOthers && !!ticket.team?.id,
    queryFn: async () =>
      unwrap(await api.GET('/lookups/assignees', { params: { query: { teamId: ticket.team!.id! } } })),
  });

  const run = async (fn: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setConflict(false);
    try {
      await fn();
      notify(success, 'success');
      onChanged();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setConflict(true);
      else notifyError(e);
    } finally {
      setBusy(false);
    }
  };

  const transition = (action: Action, text?: string) =>
    run(async () => {
      unwrap(
        await api.POST('/tickets/{ticketId}/transitions', {
          params: { path: { ticketId: ticket.id! } },
          body: { action, version: ticket.version!, comment: text || undefined },
        }),
      );
      setDialog(null);
      setComment('');
    }, 'Ticket updated');

  const assign = (assigneeId: string) =>
    run(async () => {
      unwrap(
        await api.PUT('/tickets/{ticketId}/assignment', {
          params: { path: { ticketId: ticket.id! } },
          body: { assigneeId, version: ticket.version! },
        }),
      );
    }, 'Assignment updated');

  const patch = (body: { categoryId?: string; priorityCode?: 'P1' | 'P2' | 'P3' | 'P4' }) =>
    run(async () => {
      unwrap(
        await api.PATCH('/tickets/{ticketId}', {
          params: { path: { ticketId: ticket.id! } },
          body: { version: ticket.version!, ...body },
        }),
      );
    }, 'Ticket updated');

  const actions = (ticket.allowedActions ?? []) as Action[];
  const label = (a: Action) => (isRequester && LABELS[a].requester) || LABELS[a].staff;
  const editable = !isRequester && ticket.status !== 'CLOSED';
  if (!actions.length && !canAssignOthers && !canSelfAssign && !editable) return null;

  return (
    <Box sx={{ mt: 2 }}>
      {conflict && (
        <Alert severity="warning" sx={{ mb: 1 }} action={<Button onClick={() => { setConflict(false); onChanged(); }}>Reload</Button>}>
          This ticket was changed by someone else. Reload to see the latest version.
        </Alert>
      )}
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
        {actions.map((a) => (
          <Button
            key={a}
            variant="contained"
            color={LABELS[a].color ?? 'primary'}
            disabled={busy}
            onClick={() => (LABELS[a].needsComment ? setDialog(a) : transition(a))}
          >
            {label(a)}
          </Button>
        ))}
        {canSelfAssign && (
          <Button variant="outlined" disabled={busy} onClick={() => assign('me')}>
            Assign to me
          </Button>
        )}
        {canAssignOthers && (
          <TextField
            select
            label={ticket.assignee ? 'Reassign to' : 'Assign to'}
            value=""
            onChange={(e) => assign(e.target.value)}
            sx={{ minWidth: 200, width: 'auto' }}
            disabled={busy}
          >
            {(assignees ?? [])
              .filter((u) => u.id !== ticket.assignee?.id)
              .map((u) => (
                <MenuItem key={u.id} value={u.id}>
                  {u.displayName}
                </MenuItem>
              ))}
          </TextField>
        )}
        {editable && (
          <>
            <TextField
              select
              label="Category"
              value={ticket.category?.id ?? ''}
              onChange={(e) => patch({ categoryId: e.target.value })}
              sx={{ minWidth: 160, width: 'auto' }}
              disabled={busy}
            >
              {!ticket.category && <MenuItem value="">Uncategorized</MenuItem>}
              {lookups?.categories.map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Priority"
              value={ticket.priority?.code ?? ''}
              onChange={(e) => patch({ priorityCode: e.target.value as 'P1' })}
              sx={{ minWidth: 140, width: 'auto' }}
              disabled={busy}
            >
              {lookups?.priorities.map((p) => (
                <MenuItem key={p.code} value={p.code}>
                  {p.code} · {p.name}
                </MenuItem>
              ))}
            </TextField>
          </>
        )}
      </Stack>

      <Dialog open={!!dialog} onClose={() => setDialog(null)} fullWidth maxWidth="sm">
        <DialogTitle>{dialog ? label(dialog) : ''}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            multiline
            minRows={4}
            sx={{ mt: 1 }}
            label={dialog === 'resolve' ? 'Resolution note (visible to requester)' : 'Message to requester'}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialog(null)}>Cancel</Button>
          <Button variant="contained" disabled={!comment.trim() || busy} onClick={() => dialog && transition(dialog, comment)}>
            {dialog ? label(dialog) : ''}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
