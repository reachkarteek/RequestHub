import AttachFileIcon from '@mui/icons-material/AttachFile';
import LockIcon from '@mui/icons-material/Lock';
import {
  Alert, Box, Card, CardContent, Chip, CircularProgress, Divider, Grid2 as Grid, Link, Paper, Stack,
  Tab, Tabs, Typography,
} from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import type { Schemas } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { isStaffRole } from '../../auth/RequireRole';
import { SlaBadge } from '../../components/SlaBadge';
import { fmtDateTime } from '../../lib/format';
import { problemMessage } from '../../lib/problem';
import { useNotifier } from '../../lib/notifier';
import { CommentComposer } from './CommentComposer';
import { downloadAttachment } from './download';
import { PriorityChip, StatusChip } from './StatusChip';
import { TicketActions } from './TicketActions';
import { Timeline } from './Timeline';
import { useTicket, ticketKeys } from './hooks';
import { AiPanel } from '../ai/AiPanel';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" component="div">
        {label}
      </Typography>
      <Box sx={{ mt: 0.25 }}>{children}</Box>
    </Box>
  );
}

function AttachmentList({ items }: { items?: Schemas['Attachment'][] }) {
  const { notifyError } = useNotifier();
  if (!items?.length) return null;
  return (
    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
      {items.map((a) => (
        <Chip
          key={a.id}
          icon={<AttachFileIcon />}
          label={a.fileName}
          variant="outlined"
          onClick={() => downloadAttachment(a.id!, a.fileName!).catch(notifyError)}
        />
      ))}
    </Stack>
  );
}

function CommentItem({ c }: { c: Schemas['Comment'] }) {
  const internal = c.visibility === 'INTERNAL';
  return (
    <Box
      sx={{
        p: 1.5,
        borderRadius: 1,
        border: 1,
        borderColor: internal ? 'warning.light' : 'divider',
        bgcolor: internal ? '#fff8e1' : 'background.paper',
      }}
    >
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
        <Typography variant="subtitle2">{c.author?.displayName ?? 'System'}</Typography>
        <Typography variant="caption" color="text.secondary">
          {fmtDateTime(c.createdAt)}
          {c.source === 'EMAIL' ? ' · via email' : ''}
        </Typography>
        {internal && <Chip size="small" icon={<LockIcon />} label="Internal" color="warning" variant="outlined" />}
      </Stack>
      <Typography sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{c.body}</Typography>
      <AttachmentList items={c.attachments} />
    </Box>
  );
}

/** Ticket detail: requester view (US1) plus staff actions, timeline and AI panel (US2, US6). */
export function TicketDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: t, isLoading, error } = useTicket(id);
  const [tab, setTab] = useState(0);
  const [draft, setDraft] = useState<{ body: string; aiSuggestionId?: string } | null>(null);
  const staff = isStaffRole(user?.role);

  if (isLoading) return <CircularProgress />;
  if (error || !t) return <Alert severity="error">{problemMessage(error)}</Alert>;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ticketKeys.detail(id!) });
    void qc.invalidateQueries({ queryKey: ['timeline', t.id] });
    void qc.invalidateQueries({ queryKey: ticketKeys.all });
  };

  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, lg: staff ? 8 : 12 }}>
        <Stack spacing={2}>
          <Paper sx={{ p: 2 }}>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Typography variant="overline" color="text.secondary">
                {t.reference}
              </Typography>
              <StatusChip status={t.status} />
              <PriorityChip code={t.priority?.code} name={t.priority?.name} />
              {t.needsReassignment && <Chip size="small" color="error" label="Needs reassignment" />}
            </Stack>
            <Typography variant="h5" component="h1" sx={{ mt: 0.5, wordBreak: 'break-word' }}>
              {t.title}
            </Typography>
            <Divider sx={{ my: 1.5 }} />
            <Grid container spacing={2}>
              <Grid size={{ xs: 6, md: 3 }}>
                <Field label="Category">{t.category?.name ?? 'Uncategorized'}</Field>
              </Grid>
              <Grid size={{ xs: 6, md: 3 }}>
                <Field label="Team">{t.team?.name}</Field>
              </Grid>
              <Grid size={{ xs: 6, md: 3 }}>
                <Field label="Requester">{t.requester?.displayName}</Field>
              </Grid>
              <Grid size={{ xs: 6, md: 3 }}>
                <Field label="Assignee">{t.assignee?.displayName ?? 'Unassigned'}</Field>
              </Grid>
              <Grid size={{ xs: 6, md: 3 }}>
                <Field label="Created">{fmtDateTime(t.createdAt)}</Field>
              </Grid>
              <Grid size={{ xs: 6, md: 3 }}>
                <Field label="Source">{t.source === 'EMAIL' ? 'Email' : 'Portal'}</Field>
              </Grid>
              {t.sla && (
                <>
                  <Grid size={{ xs: 6, md: 3 }}>
                    <Field label="SLA">
                      <SlaBadge sla={t.sla} />
                    </Field>
                  </Grid>
                  <Grid size={{ xs: 6, md: 3 }}>
                    <Field label="Resolution due">{fmtDateTime(t.sla.resolutionDueAt)}</Field>
                  </Grid>
                </>
              )}
            </Grid>
            <TicketActions ticket={t} onChanged={refresh} />
          </Paper>

          <Paper sx={{ p: 2 }}>
            <Typography variant="subtitle1" gutterBottom>
              Description
            </Typography>
            <Typography sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{t.description}</Typography>
            <AttachmentList items={t.attachments} />
          </Paper>

          <Paper sx={{ p: 2 }}>
            <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
              <Tab label={`Conversation (${t.comments?.length ?? 0})`} />
              <Tab label="Timeline" />
            </Tabs>
            {tab === 0 && (
              <Stack spacing={1.5}>
                {t.comments?.length ? (
                  t.comments.map((c) => <CommentItem key={c.id} c={c} />)
                ) : (
                  <Typography color="text.secondary">No comments yet.</Typography>
                )}
                <Divider />
                {t.status === 'CLOSED' ? (
                  <Alert severity="info">This request is closed.</Alert>
                ) : (
                  <CommentComposer ticketId={t.id!} staff={staff} draft={draft} onPosted={() => { setDraft(null); refresh(); }} />
                )}
              </Stack>
            )}
            {tab === 1 && <Timeline ticketId={t.id!} />}
          </Paper>
        </Stack>
      </Grid>
      {staff && (
        <Grid size={{ xs: 12, lg: 4 }}>
          <Card>
            <CardContent>
              <AiPanel ticket={t} onDraft={(d) => { setDraft(d); setTab(0); }} onApplied={refresh} />
            </CardContent>
          </Card>
          {t.status === 'NEW' && !t.assignee && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
              Tip: assign this ticket to start work. <Link href="/queue">Back to queue</Link>
            </Typography>
          )}
        </Grid>
      )}
    </Grid>
  );
}
