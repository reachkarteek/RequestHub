# Data Model: Service Request Management Portal

**Feature**: 001-service-request-portal | **Date**: 2026-12-12

All timestamps are `timestamptz` stored in UTC. All primary keys are UUID v7 unless noted.
Every mutable table has `created_at` and `updated_at`.

## Enumerations

| Enum | Values |
|------|--------|
| `Role` | `REQUESTER`, `ANALYST`, `TEAM_LEAD`, `ADMIN` |
| `UserStatus` | `PENDING_VERIFICATION`, `ACTIVE`, `DEACTIVATED` |
| `TicketStatus` | `NEW`, `ASSIGNED`, `IN_PROGRESS`, `PENDING_USER`, `RESOLVED`, `CLOSED` |
| `TicketSource` | `PORTAL`, `EMAIL` |
| `CommentVisibility` | `PUBLIC`, `INTERNAL` |
| `AuditSource` | `PORTAL`, `EMAIL`, `SYSTEM`, `AI_SUGGESTED` |
| `SlaState` | `ON_TRACK`, `AT_RISK`, `BREACHED`, `PAUSED`, `MET` |
| `AiSuggestionType` | `CATEGORY`, `SUMMARY`, `REPLY_DRAFT`, `SENTIMENT`, `SIMILAR` |
| `AiSuggestionOutcome` | `PENDING`, `ACCEPTED`, `EDITED`, `IGNORED`, `DISCARDED` |
| `UserTokenPurpose` | `EMAIL_VERIFY`, `PASSWORD_RESET` |
| `InboundEmailResult` | `TICKET_CREATED`, `COMMENT_ADDED`, `REJECTED_UNKNOWN_SENDER`, `REJECTED_INVALID`, `DUPLICATE` |

## Entities

### User

| Field | Type | Rules |
|-------|------|-------|
| id | uuid | PK |
| email | citext | unique, valid email, ≤ 254 chars |
| display_name | text | 1–100 chars |
| password_hash | text | bcrypt, cost 12 |
| role | Role | exactly one (FR-007) |
| status | UserStatus | self-registered start `PENDING_VERIFICATION`; admin-created start `ACTIVE` |
| team_id | uuid → Team | required for `ANALYST`/`TEAM_LEAD`; null for `REQUESTER`; optional for `ADMIN` |
| must_change_password | bool | true for admin-created/reset accounts (FR-006) |
| failed_login_count | int | reset on success |
| locked_until | timestamptz? | set to now+15m on 5th failure (FR-005) |
| token_version | int | incremented to invalidate sessions (FR-004) |
| notification_prefs | jsonb | per-event opt-out for non-essential events (FR-023) |
| last_login_at | timestamptz? | |

### RefreshToken

| Field | Type | Rules |
|-------|------|-------|
| id | uuid | PK |
| user_id | uuid → User | |
| family_id | uuid | rotation family; reuse revokes family |
| token_hash | text | SHA-256, unique |
| expires_at | timestamptz | ≤ 7 days from family start |
| last_used_at | timestamptz | idle timeout 24h |
| revoked_at | timestamptz? | |
| replaced_by_id | uuid? | |
| user_agent, ip | text | for audit |

### UserToken (verification / reset)

`id`, `user_id`, `purpose` (UserTokenPurpose), `token_hash` (unique), `expires_at`
(24h verify / 1h reset), `used_at?`. Single use.

### Team

`id`, `name` (unique, 1–80), `description?`, `active` (bool). A Team has many Users
(Analysts, Team Leads) and many Categories.

### Category

`id`, `name` (unique per team, 1–80), `team_id → Team` (routing owner), `active` (bool).
Inactive categories cannot be selected for new tickets; AI suggestions referencing an
inactive/unknown category are `DISCARDED`.

### Priority

| Field | Type | Rules |
|-------|------|-------|
| id | smallint | PK |
| code | text | unique: `P1`–`P4` (seeded) |
| name | text | e.g. Critical, High, Medium, Low |
| sort_order | smallint | |

### SlaPolicy

| Field | Type | Rules |
|-------|------|-------|
| id | uuid | PK |
| name | text | |
| time_zone | text | IANA zone, e.g. `Asia/Kolkata` |
| business_days | smallint[] | ISO weekdays, default `{1,2,3,4,5}` |
| business_start, business_end | time | default 09:00–17:00; start < end |
| holidays | date[] | |
| is_active | bool | exactly one active policy at a time |
| effective_from | timestamptz | |

### SlaTarget

`sla_policy_id → SlaPolicy`, `priority_id → Priority` (composite PK),
`response_minutes` (> 0, business minutes), `resolution_minutes` (≥ response_minutes),
`calendar_hours` (bool — P1 may run 24×7 if true).

### Ticket

| Field | Type | Rules |
|-------|------|-------|
| id | uuid | PK |
| reference | text | unique, `SR-` + 6-digit zero-padded from a sequence (FR-012) |
| title | text | 1–200 chars |
| description | text | 1–20,000 chars |
| status | TicketStatus | see state machine |
| priority_id | smallint → Priority | |
| category_id | uuid → Category | nullable until triaged (email intake) |
| team_id | uuid → Team | required; derived from category, else `tickets.default_team_id` setting (FR-009) |
| requester_id | uuid → User | role `REQUESTER` (or staff raising on own behalf) |
| assignee_id | uuid? → User | must be active `ANALYST`/`TEAM_LEAD` in `team_id` when assigned; kept (not cleared) if that user is later deactivated |
| needs_reassignment | bool | default false; set true on open tickets when the assignee is deactivated; cleared on reassignment |
| source | TicketSource | |
| sla_policy_id | uuid → SlaPolicy | snapshot at creation |
| response_due_at, resolution_due_at | timestamptz | computed at creation (FR-019) |
| first_responded_at | timestamptz? | first public staff comment or transition to `IN_PROGRESS` |
| sla_paused_at | timestamptz? | set while `PENDING_USER` |
| sla_paused_seconds | int | accumulated business seconds paused |
| resolved_at, closed_at | timestamptz? | |
| sentiment | text? | `positive`/`neutral`/`negative`; copied from the latest `SENTIMENT` suggestion by the AI enrichment job (informational, not an action on the ticket) |
| search_vector | tsvector | generated (title, description) |
| embedding | vector(1536)? | for similar-ticket search |
| version | int | optimistic lock (R13) |

**Indexes**: `reference` unique; GIN on `search_vector`; trigram on `title`; `(status)`,
`(team_id, status)`, `(assignee_id, status)`, `(requester_id, created_at)`,
`(category_id, created_at)`, `(resolution_due_at) WHERE status NOT IN ('RESOLVED','CLOSED')`,
`(team_id) WHERE needs_reassignment`;
HNSW on `embedding`.

**Derived (not stored)**: `sla_state` computed from due times, pause state, and now:
`PAUSED` if `sla_paused_at` set; `MET`/`BREACHED` once resolved; else `BREACHED` if
now > due; `AT_RISK` if remaining < 20% of target; else `ON_TRACK`.

### Ticket state machine (Principle I, FR-013)

```text
NEW ──assign / self-assign──▶ ASSIGNED ──start──▶ IN_PROGRESS ──resolve──▶ RESOLVED ──close──▶ CLOSED
                                                    │    ▲                    │
                                       request info │    │ requester replies  │ reopen (before close)
                                                    ▼    │                    ▼
                                                 PENDING_USER            IN_PROGRESS
```

Reassignment is **not** a transition: it changes `assignee_id` (and clears
`needs_reassignment`) while the status stays as it is (`ASSIGNED`, `IN_PROGRESS`, or
`PENDING_USER`) — FR-014.

| From | To | Allowed actor | Side effects |
|------|----|---------------|--------------|
| NEW | ASSIGNED | Team Lead (any analyst in team), Analyst (self only), Admin | set assignee |
| ASSIGNED | IN_PROGRESS | Assignee, Team Lead, Admin | set `first_responded_at` if null |
| IN_PROGRESS | PENDING_USER | Assignee, Team Lead | requires public comment; pause SLA; notify requester |
| PENDING_USER | IN_PROGRESS | System (requester public comment/email reply), Assignee | resume SLA, extend due times |
| IN_PROGRESS | RESOLVED | Assignee, Team Lead | requires resolution note; `resolved_at` |
| RESOLVED | CLOSED | Requester (confirm), System (5 business days, FR-016), Admin | `closed_at` |
| RESOLVED | IN_PROGRESS | Requester (reopen), Team Lead | clear `resolved_at` |

Any other transition → `422` `invalid-transition`. `CLOSED` is terminal.

**Reassignment** (not a transition): allowed for Team Lead and Admin on tickets in `ASSIGNED`,
`IN_PROGRESS`, or `PENDING_USER`; status unchanged; audited as `ticket.assigned`.

**First response**: `first_responded_at` is set by whichever happens first — the
`ASSIGNED → IN_PROGRESS` transition or the first `PUBLIC` comment by a staff user.

### Comment

`id`, `ticket_id → Ticket`, `author_id → User` (null for system), `body` (1–20,000),
`visibility` (CommentVisibility; Requesters can only create `PUBLIC`), `source`
(`PORTAL`/`EMAIL`/`SYSTEM`), `ai_suggestion_id?` (if body originated from an AI draft),
`created_at`. Comments are immutable after creation.

### Attachment

`id`, `ticket_id`, `comment_id?`, `uploader_id`, `file_name` (≤ 255), `mime_type`
(allow-list), `size_bytes` (≤ 10,485,760), `storage_key`, `sha256`. Max 5 per ticket
creation / per comment.

### AuditEntry (append-only)

| Field | Type | Rules |
|-------|------|-------|
| id | bigint identity | PK |
| occurred_at | timestamptz | default now() |
| actor_id | uuid? | null for system |
| actor_role | Role? | snapshot |
| action | text | e.g. `ticket.created`, `ticket.status_changed`, `auth.login_failed`, `user.deactivated`, `access.denied` |
| entity_type, entity_id | text, text | |
| before, after | jsonb? | changed fields only |
| source | AuditSource | |
| request_id | text? | correlation id |
| ip | inet? | |

Enforcement: application DB role has `INSERT, SELECT` only on `audit_entries`; a trigger
rejects `UPDATE`/`DELETE` (Principle I, FR-033). Indexes on `(entity_type, entity_id)`,
`(actor_id, occurred_at)`, `(occurred_at)`.

### AiSuggestion

`id`, `ticket_id`, `type` (AiSuggestionType), `content` (jsonb — e.g. `{categoryId,
confidence}`, `{summary}`, `{draft}`, `{label, score}`, `{ticketIds[]}`), `model`,
`prompt_version`, `outcome` (AiSuggestionOutcome), `reviewed_by?`, `reviewed_at?`,
`created_at`.

### Notification

`id`, `recipient_id → User`, `ticket_id?`, `event` (`ticket.created`, `ticket.assigned`,
`ticket.status_changed`, `comment.public_added`, `sla.at_risk`, `sla.breached`,
`auth.verify_email`, `auth.password_reset`, `ticket.needs_reassignment`), `channel`
(`EMAIL`), `message_id` (unique, outbound RFC Message-ID), `status` (`QUEUED`, `SENT`,
`FAILED`), `attempts`, `sent_at?`.
Essential events ignore opt-outs (FR-023): `auth.verify_email`, `auth.password_reset`,
`sla.at_risk`, `sla.breached`, `ticket.needs_reassignment`. All others are opt-outable via
`users.notification_prefs`.

### SlaEvent

`ticket_id`, `type` (`AT_RISK`, `BREACHED`), `target` (`RESPONSE`, `RESOLUTION`),
`occurred_at`. Unique `(ticket_id, type, target)` guarantees one-time notification (FR-020).

### InboundEmail

`id`, `message_id` (unique — idempotency, FR-022), `from_address`, `subject`,
`received_at`, `result` (InboundEmailResult), `ticket_id?`, `comment_id?`, `error?`.

### SystemSetting

Key/value (`key` text PK, `value` jsonb): `ai.enabled`, `email.support_address`,
`tickets.default_team_id` (seeded to "Service Desk"; must reference an active team),
`tickets.auto_close_business_days` (default 5), `sla.at_risk_threshold` (default 0.2,
range 0.05–0.9).

## Relationships (summary)

```text
Team 1─* User (staff)        Team 1─* Category        Category 1─* Ticket
User(requester) 1─* Ticket   User(assignee) 1─* Ticket
Ticket 1─* Comment 1─* Attachment      Ticket 1─* Attachment
Ticket 1─* AiSuggestion      Ticket 1─* SlaEvent       Ticket *─1 SlaPolicy 1─* SlaTarget *─1 Priority
User 1─* RefreshToken        User 1─* UserToken        User 1─* Notification
InboundEmail *─1 Ticket      AuditEntry → any entity (polymorphic by entity_type/id)
```
