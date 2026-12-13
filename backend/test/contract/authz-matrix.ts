/**
 * Declarative authorization matrix (SC-008, Constitution Principle II). Every operation in
 * contracts/openapi.yaml MUST appear here; the matrix test fails for any missing entry.
 *
 *  'public' — no authentication required
 *  'any'    — any authenticated role (resource scope still applies)
 *  Role[]   — only these roles
 */
export type Access = 'public' | 'any' | ('REQUESTER' | 'ANALYST' | 'TEAM_LEAD' | 'ADMIN')[];

const STAFF = ['ANALYST', 'TEAM_LEAD', 'ADMIN'] as const;
const LEADS = ['TEAM_LEAD', 'ADMIN'] as const;
const ADMIN = ['ADMIN'] as const;

export const AUTHZ: Record<string, Access> = {
  'POST /auth/register': 'public',
  'POST /auth/verify-email': 'public',
  'POST /auth/resend-verification': 'public',
  'POST /auth/login': 'public',
  'POST /auth/refresh': 'public',
  'POST /auth/logout': 'any',
  'POST /auth/forgot-password': 'public',
  'POST /auth/reset-password': 'public',
  'GET /me': 'any',
  'PATCH /me': 'any',
  'POST /me/password': 'any',
  'GET /me/summary': ['ANALYST', 'TEAM_LEAD'],
  'GET /lookups': 'any',
  'GET /lookups/assignees': [...STAFF],
  'GET /tickets': 'any',
  'POST /tickets': 'any',
  'GET /tickets/{ticketId}': 'any',
  'PATCH /tickets/{ticketId}': 'any',
  'PUT /tickets/{ticketId}/assignment': [...STAFF],
  'GET /tickets/{ticketId}/transitions': 'any',
  'POST /tickets/{ticketId}/transitions': 'any',
  'GET /tickets/{ticketId}/timeline': 'any',
  'POST /tickets/{ticketId}/comments': 'any',
  'GET /attachments/{attachmentId}': 'any',
  'GET /tickets/{ticketId}/ai/suggestions': [...STAFF],
  'POST /tickets/{ticketId}/ai/reply-draft': [...STAFF],
  'GET /tickets/{ticketId}/ai/similar': [...STAFF],
  'POST /ai/suggestions/{suggestionId}/review': [...STAFF],
  'GET /reports/{report}': [...LEADS],
  'GET /reports/{report}/export': [...LEADS],
  'GET /admin/users': [...ADMIN],
  'POST /admin/users': [...ADMIN],
  'PATCH /admin/users/{userId}': [...ADMIN],
  'POST /admin/users/{userId}/reset-password': [...ADMIN],
  'GET /admin/teams': [...ADMIN],
  'POST /admin/teams': [...ADMIN],
  'PATCH /admin/teams/{teamId}': [...ADMIN],
  'GET /admin/categories': [...ADMIN],
  'POST /admin/categories': [...ADMIN],
  'PATCH /admin/categories/{categoryId}': [...ADMIN],
  'GET /admin/sla-policies': [...ADMIN],
  'POST /admin/sla-policies': [...ADMIN],
  'POST /admin/sla-policies/{policyId}/activate': [...ADMIN],
  'GET /admin/settings': [...ADMIN],
  'PATCH /admin/settings': [...ADMIN],
  'GET /admin/inbound-emails': [...ADMIN],
  'GET /audit': [...ADMIN],
  'GET /health/live': 'public',
  'GET /health/ready': 'public',
};
