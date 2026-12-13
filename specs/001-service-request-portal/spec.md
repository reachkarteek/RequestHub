# Feature Specification: RequestHub — Service Request Management Portal

**Feature Branch**: `001-service-request-portal`

**Created**: 2026-12-12

**Product name**: RequestHub (formerly the working title "SRMP")

**Last updated**: 2026-12-12 — analyst Home page, product name and visual design (see Clarifications)

**Status**: Draft

**Input**: User description: "Build Interactive web application using the requirement document. Application will be hosted in local for now. Use local authentications stored in DB."

**Source**: `SRMP Business Requirements Document.docx` (Service Request Management Platform BRD)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sign in and raise a service request (Priority: P1)

A Requester signs in with their username/email and password, submits a new service request
through the web portal (title, description, category, priority, optional attachments), and
later returns to see its status, add comments, and respond when support asks for more
information.

**Why this priority**: Without secure sign-in and ticket intake there is no product. This
slice alone replaces ad-hoc request channels with a single tracked record.

**Independent Test**: Create a Requester account, sign in, submit a request, sign out and back
in, and confirm the request appears in "My Requests" with status `New` and full history.

**Acceptance Scenarios**:

1. **Given** a registered Requester, **When** they sign in with valid credentials, **Then**
   they land on their request list and stay signed in until they sign out or their session
   expires.
2. **Given** a signed-in Requester, **When** they submit a request with all required fields,
   **Then** a ticket is created with a unique reference number, status `New`, and a
   confirmation is shown.
3. **Given** a Requester with an existing ticket, **When** they open it, **Then** they see its
   current status, public comments, and timeline, but not internal notes.
4. **Given** a Requester, **When** they try to open another requester's ticket, **Then** access
   is denied.
5. **Given** invalid credentials, **When** sign-in is attempted 5 times in a row, **Then** the
   account is temporarily locked and the user is told to retry later.

---

### User Story 2 - Triage, assign, and work tickets through the lifecycle (Priority: P1)

Support Analysts view a queue of tickets, pick up or are assigned tickets, move them through
`New → Assigned → In Progress → Pending User → Resolved → Closed`, communicate with the
requester via public comments, and record internal notes. Team Leads assign and reassign
tickets across their team.

**Why this priority**: Ticket intake only delivers value when someone can act on it; this
completes the core end-to-end loop.

**Independent Test**: With seeded Analyst and Team Lead accounts, a Team Lead assigns a `New`
ticket, the Analyst moves it through each state to `Closed`, and the timeline shows every step.

**Acceptance Scenarios**:

1. **Given** a `New` ticket, **When** a Team Lead assigns it to an Analyst, **Then** status
   becomes `Assigned` and the Analyst sees it in "My Queue".
2. **Given** an `Assigned` ticket, **When** the Analyst starts work, **Then** status becomes
   `In Progress`.
3. **Given** an `In Progress` ticket, **When** the Analyst requests information from the
   requester, **Then** status becomes `Pending User` and the requester is notified.
4. **Given** a `Pending User` ticket, **When** the requester replies, **Then** status returns
   to `In Progress`.
5. **Given** a `Resolved` ticket, **When** the requester confirms or 5 business days pass with
   no response, **Then** status becomes `Closed`.
6. **Given** a `Resolved` ticket, **When** the requester reports the issue persists before it
   is closed, **Then** the ticket is reopened to `In Progress`.
7. **Given** any ticket, **When** a user attempts a transition not allowed by the lifecycle or
   by their role, **Then** the transition is rejected with a clear message.

---

### User Story 3 - SLA tracking and breach visibility (Priority: P2)

Each ticket has response and resolution targets based on its priority. Analysts and Team Leads
see time remaining, "at risk" warnings, and breaches; the clock pauses while the ticket is
`Pending User`.

**Why this priority**: Improving SLA compliance is a primary business objective, but it builds
on the working lifecycle.

**Independent Test**: Configure a short SLA for a priority, create a ticket, and observe it move
from "on track" to "at risk" to "breached"; confirm time in `Pending User` is excluded.

**Acceptance Scenarios**:

1. **Given** a new ticket with priority P2, **When** it is created, **Then** response and
   resolution due times are calculated from the active SLA policy and shown on the ticket.
2. **Given** a ticket whose remaining time falls below 20% of the target, **When** a queue is
   viewed, **Then** the ticket is flagged "at risk".
3. **Given** a ticket past its due time, **When** viewed, **Then** it is flagged "breached" and
   the assigned Analyst and Team Lead are notified once.
4. **Given** a ticket in `Pending User` for 2 hours, **When** it returns to `In Progress`,
   **Then** due times are extended by 2 hours.

---

### User Story 4 - Email-based ticket intake and notifications (Priority: P2)

Requesters can raise a ticket by sending an email to the support mailbox; replies to
notification emails are added to the ticket as comments. Users receive email notifications for
key events (ticket created, assigned, status changed, comment added, SLA breach).

**Why this priority**: Email intake is in scope per the BRD and lowers the barrier for
requesters, but the portal path works without it.

**Independent Test**: Send an email to the support mailbox in the local environment and confirm
a ticket is created; reply to its notification and confirm the reply appears as a comment.

**Acceptance Scenarios**:

1. **Given** an email from a known requester address, **When** it arrives, **Then** a ticket is
   created with the subject as title and body as description, linked to that requester.
2. **Given** a reply to a ticket notification, **When** it arrives, **Then** it is appended as a
   comment on the original ticket rather than creating a new ticket.
3. **Given** the same email processed twice, **When** intake runs, **Then** only one ticket or
   comment results.
4. **Given** an email from an unknown sender, **When** it arrives, **Then** no ticket is created,
   the sender receives an automatic reply inviting them to register on the portal, and the
   email is logged as "rejected – unknown sender" (never silently discarded).

---

### User Story 5 - Dashboards and reports (Priority: P2)

Team Leads and Administrators view dashboards for Open Tickets, SLA Compliance, Trends, Team
Performance, and Category Analysis, filtered by date range, team, category, and priority.
Analysts and Team Leads also have a personal Home page (User Story 8).

**Why this priority**: Management reporting is a business objective; it depends on tickets and
SLA data already existing.

**Independent Test**: With seeded ticket data, open each dashboard, apply filters, and confirm
totals match the underlying ticket list.

**Acceptance Scenarios**:

1. **Given** seeded tickets, **When** a Team Lead opens the Open Tickets dashboard, **Then**
   counts by status, priority, and assignee match the ticket list for the same filters.
2. **Given** a date range, **When** SLA Compliance is viewed, **Then** it shows the percentage
   of tickets meeting response and resolution targets in that period.
3. **Given** a Requester, **When** they attempt to open dashboards, **Then** access is denied.
4. **Given** any report view, **When** the user exports it, **Then** a CSV containing the
   displayed data is downloaded.

---

### User Story 8 - Staff Home page: my workload at a glance (Priority: P2)

When an Analyst or Team Lead signs in, their Home page shows a welcome banner, summary tiles for
their own workload and SLA performance, and the most urgent unassigned tickets in their team.
Every tile is clickable and opens the list of exactly the tickets it counts, and an unassigned
ticket can be taken with one click.

**Why this priority**: Staff need to see what needs attention now — tickets waiting on them,
tickets about to miss or already missing their SLA, and new work nobody has picked up — without
building filters by hand. It depends on tickets, assignment and SLA data (US1–US3).

**Independent Test**: With tickets assigned to an Analyst in different states and SLA
conditions, plus unassigned tickets in their team, open Home and confirm each tile's number,
click each tile and confirm the list it opens shows the same number of tickets, then use
"Assign to me" on an unassigned ticket and confirm it moves to the Analyst's open tickets.

**Acceptance Scenarios**:

1. **Given** an Analyst with tickets assigned to them, **When** they open Home, **Then** they see
   tiles for: Open assigned to me, On hold, At risk, Breached, Unassigned in my team, Resolved
   (last 30 days), First response SLA %, and Resolution SLA %.
2. **Given** any summary tile, **When** the Analyst clicks it, **Then** a ticket list opens
   filtered to exactly the tickets the tile counts, the active filters are shown and can be
   cleared, and the list total equals the tile's number.
3. **Given** tickets assigned to the Analyst in `Pending User`, **When** Home is viewed, **Then**
   the On hold tile shows their count and opens that list.
4. **Given** tickets the Analyst first responded to and resolved in the last 30 days, **When**
   Home is viewed, **Then** First response SLA % and Resolution SLA % are shown separately, each
   with the number of tickets it is based on, and coloured green (≥ 90%), amber (≥ 75%) or red.
5. **Given** unassigned `New` tickets in the Analyst's team, **When** Home is viewed, **Then** up
   to 10 are listed in priority order with SLA status and waiting time, plus the total and a link
   to the full Unassigned queue.
6. **Given** an unassigned ticket on Home, **When** the Analyst clicks "Assign to me", **Then** it
   is assigned to them (status `Assigned`) and the counts refresh; **if** someone else assigned
   it first, **then** they are told it was just taken and the list refreshes.

---

### User Story 6 - AI-assisted ticket handling (Priority: P3)

When a ticket is created, the system suggests a category and summarizes long descriptions.
Analysts can request a draft reply, see detected requester sentiment, and view similar past
tickets. All suggestions are reviewable and can be accepted, edited, or ignored.

**Why this priority**: Improves speed and consistency, but the platform must be fully usable
without it.

**Independent Test**: Create a ticket and confirm a category suggestion and summary appear; ask
for a draft reply, edit and send it; disable the AI service and confirm ticket handling still
works.

**Acceptance Scenarios**:

1. **Given** a new ticket, **When** it is created, **Then** a suggested category with
   confidence is shown and can be accepted or changed by an Analyst.
2. **Given** an Analyst viewing a ticket, **When** they request a draft reply, **Then** a draft
   appears in the reply box and is only sent after the Analyst explicitly sends it.
3. **Given** a ticket, **When** an Analyst opens "Similar tickets", **Then** up to 5 related
   resolved tickets are listed with links.
4. **Given** the AI service is unavailable, **When** tickets are created or worked, **Then** all
   non-AI functions work normally and AI panels show "suggestions unavailable".
5. **Given** an accepted AI suggestion, **When** the ticket history is viewed, **Then** the
   change is recorded as AI-suggested and accepted by the named Analyst.

---

### User Story 7 - Administration and audit (Priority: P2)

Administrators manage user accounts and roles, teams, categories, priorities, and SLA policies,
and can search the audit log of all ticket and administrative actions.

**Why this priority**: Required to operate the system and satisfy auditability, but initial
configuration can be seeded for earlier stories.

**Independent Test**: As Administrator, create a user, assign a role and team, add a category,
change an SLA target, then find each action in the audit log.

**Acceptance Scenarios**:

1. **Given** an Administrator, **When** they create a user with a role, **Then** the user can
   sign in with the initial credentials and is required to change their password on first
   sign-in.
2. **Given** an Administrator, **When** they deactivate a user, **Then** that user can no longer
   sign in and their existing sessions end; their historical tickets remain.
3. **Given** any ticket or admin change, **When** the audit log is searched by ticket, user, or
   date, **Then** the entry shows who, what, when, and before/after values.
4. **Given** a non-Administrator, **When** they attempt any admin function, **Then** access is
   denied.

---

### Clarifications

#### Session 2026-12-12

- Q: How are Requester accounts created? → A: Self-registration on the portal with email
  verification; Administrators may also create them. Unknown email senders get an invitation
  to register (default applied at planning; user may override).

#### Session 2026-12-12 (analysis remediation)

- Reassignment changes only the assignee, never the status (FR-014).
- Tickets without a category go to a configurable default team (FR-009).
- Deactivated Analyst's tickets are marked "needs reassignment" rather than unassigned.
- Forced password change is enforced by the server, not just the UI (FR-006).
- Unverified users can request a new verification link (FR-003).
- Essential vs. optional notifications defined (FR-023); dashboard metrics defined (FR-024);
  at-risk threshold default 20%, configurable (FR-019); P1 runs 24×7 (Assumptions).

#### Session 2026-12-12 (Home page, product name, visual design)

- Q: What is the product called? → A: **RequestHub** (replaces the working title "SRMP") in the
  interface, browser title, emails and documentation (FR-040).
- Q: What should the analyst Home page show? → A: Clickable summary tiles, an unassigned-tickets
  panel with one-click self-assignment, and a welcome banner with quick actions (US8,
  FR-036–FR-039).
- Q: What does "On hold" mean? → A: Tickets assigned to me in `Pending User` (waiting on the
  requester) — the only paused status.
- Q: How is SLA compliance shown? → A: Split into First response SLA % (tickets assigned to me
  whose first response was in the last 30 days, whoever responded) and Resolution SLA %
  (tickets I resolved in the last 30 days).
- Q: Which unassigned tickets are counted? → A: Unassigned `New` tickets the user can see — their
  team's queue (plus any they raised) — the same set as the Queue's Unassigned tab.
- Q: Must tile numbers match the lists they open? → A: Yes, exactly (SC-010). A ticket that was on
  hold after a late first response counts as both On hold and Breached.
- Q: What visual style? → A: A modern look based on the React brand palette (charcoal, React
  cyan, React blue) that still meets WCAG 2.1 AA contrast (FR-041, SC-011).

### Edge Cases

- A session expires mid-edit: the user is prompted to sign in again and unsaved form content is
  not lost silently (user is warned before leaving).
- Two Analysts update the same ticket at once: the second save is rejected or warned of the
  conflicting change rather than silently overwriting it.
- An assigned Analyst is deactivated: their open tickets keep their status and current
  assignee, are marked "needs reassignment", appear in the Team Lead's reassignment view, and
  the Team Lead is notified; the mark clears when the ticket is reassigned.
- An attachment exceeds the size limit or is a disallowed type: upload is rejected with a clear
  message.
- An inbound email has no subject or only attachments: ticket is created with a default title.
- SLA policy is changed while tickets are open: existing tickets keep the targets assigned at
  creation; new tickets use the new policy.
- A password reset is requested for an unknown email: the response is identical to a known
  email to avoid revealing which accounts exist.
- The AI service returns a category that no longer exists: the suggestion is discarded.

## Requirements *(mandatory)*

### Functional Requirements

**Authentication & Accounts**

- **FR-001**: System MUST authenticate users with credentials (email and password) stored and
  verified within the application's own user store; no external identity provider is used.
- **FR-002**: System MUST store passwords only as salted, one-way hashes and enforce a minimum
  password policy (at least 10 characters, including letters and numbers).
- **FR-003**: Requesters MUST be able to self-register on the portal; the account is inactive
  until the email address is confirmed via a time-limited (24h) verification link. An
  unverified user MUST be able to request a new verification link, which invalidates any
  earlier link; the response MUST NOT reveal whether the email is registered.
  Administrators MAY also create Requester accounts directly. Analyst, Team Lead, and
  Administrator accounts MUST be created only by Administrators.
- **FR-004**: System MUST keep users signed in with short-lived sessions that renew silently
  while active, and MUST end sessions on sign-out, deactivation, or password change.
- **FR-005**: System MUST lock an account for 15 minutes after 5 consecutive failed sign-in
  attempts.
- **FR-006**: Users MUST be able to change their password; Administrators MUST be able to reset
  a user's password, forcing a change at next sign-in. While a forced change is pending, the
  user MUST NOT be able to do anything other than change their password, view their own
  profile, or sign out. Self-service "forgot password" MUST send a time-limited reset link by
  email.

**Roles & Access**

- **FR-007**: System MUST support four roles — Requester, Support Analyst, Team Lead,
  Administrator — each user holding exactly one role.
- **FR-008**: Requesters MUST only see and act on tickets they raised.
- **FR-009**: Analysts MUST see tickets in their team's queue and tickets assigned to them;
  Team Leads MUST see all tickets for their team; Administrators MUST see all tickets. Every
  ticket MUST belong to a team: tickets without a category (e.g., from email) MUST be routed to
  a configurable default team so they are visible for triage.
- **FR-010**: Every action MUST be authorized by role; unauthorized attempts MUST be denied and
  recorded in the audit log.

**Tickets & Lifecycle**

- **FR-011**: Users MUST be able to create tickets via the portal with title, description,
  category, priority (P1–P4), and up to 5 attachments of 10 MB each.
- **FR-012**: Each ticket MUST receive a unique, human-readable reference (e.g., `SR-000123`).
- **FR-013**: Ticket status MUST follow only the lifecycle `New → Assigned → In Progress →
  Pending User → Resolved → Closed`, plus the defined returns (`Pending User → In Progress`,
  `Resolved → In Progress` on reopen).
- **FR-014**: Team Leads MUST be able to assign/reassign tickets within their team; Analysts
  MUST be able to self-assign unassigned tickets in their team's queue. Reassignment changes
  only the assignee; it MUST NOT change the ticket's status.
- **FR-015**: Tickets MUST support public comments (visible to requester) and internal notes
  (staff only).
- **FR-016**: `Resolved` tickets MUST auto-close after 5 business days without requester
  response.
- **FR-017**: Users MUST be able to search and filter ticket lists by reference, text, status
  (one or several), priority, category, assignee (a person, "me", or unassigned), team, created
  date range, SLA state, "resolved since" and "first responded since". Filters MUST be
  expressible in a shareable link so other pages can open a pre-filtered list; active filters
  MUST be visible and individually removable, with a single action to clear them all.

**SLA**

- **FR-018**: Administrators MUST be able to define response and resolution targets per
  priority, with business hours and holidays.
- **FR-019**: System MUST calculate due times at ticket creation, pause the SLA clock during
  `Pending User`, and show status as on track, at risk (less than a threshold share of the
  target time remaining — default 20%, configurable by Administrators between 5% and 90%), or
  breached. The response clock stops at the first public staff comment or when work starts,
  whichever comes first.
- **FR-020**: System MUST notify the assigned Analyst and their Team Lead once when a ticket
  becomes at risk and once when it breaches.

**Email**

- **FR-021**: System MUST create tickets from emails sent to the configured support mailbox and
  append replies to existing tickets as comments, matched by ticket reference.
- **FR-022**: Email processing MUST be idempotent — the same message never creates duplicate
  tickets or comments.
- **FR-023**: System MUST send email notifications for ticket created, assigned, status
  changed, public comment added, and SLA at-risk/breach. Essential notifications — account
  emails (verification, password reset) and SLA at-risk/breach alerts to staff — are always
  sent; users MUST be able to opt out of each of the other (non-essential) notification types.

**Reporting**

- **FR-024**: System MUST provide dashboards for Open Tickets, SLA Compliance, Trends, Team
  Performance, and Category Analysis, filterable by date range, team, category, and priority:
  - *Open Tickets*: count of open tickets by status, priority, and assignee.
  - *SLA Compliance*: percentage of tickets meeting response and resolution targets.
  - *Trends*: tickets created vs. resolved per day, week, or month.
  - *Team Performance*: per Analyst — tickets resolved, average resolution time, SLA %.
  - *Category Analysis*: per category — ticket volume, average resolution time, breach rate.
- **FR-025**: Dashboards MUST be visible to Team Leads and Administrators; Analysts and Team
  Leads MUST see a personal Home page with their own workload and SLA performance (FR-036–FR-039).
- **FR-026**: Report data MUST be exportable to CSV.

**Staff Home page**

- **FR-036**: The Home page for Analysts and Team Leads MUST show these summary tiles: Open
  assigned to me; On hold (my tickets in `Pending User`); At risk; Breached (my open tickets in
  those SLA states); Unassigned in my team; Resolved in the last 30 days; First response SLA %;
  and Resolution SLA % (each percentage showing how many tickets it is based on).
- **FR-037**: Every summary tile MUST be clickable and open the ticket list (or queue) filtered
  to exactly the tickets it counts; the number on the tile MUST equal the total of that list.
- **FR-038**: The Home page MUST list up to 10 unassigned `New` tickets visible to the user, in
  priority order, with reference, title, priority, SLA status and waiting time, the total
  unassigned count, and a link to the full Unassigned queue. Each row MUST open the ticket and
  offer "Assign to me"; if another user assigned it first, the user MUST be told and the list
  refreshed.
- **FR-039**: SLA percentage tiles MUST be colour-coded — green at 90% or above, amber at 75% or
  above, red below 75% — and colour MUST never be the only way information is conveyed.

**Product identity & accessibility**

- **FR-040**: The product MUST be presented as **RequestHub** consistently in the interface,
  browser title, sign-in pages, outgoing emails (subjects, sender name, layout) and API
  documentation.
- **FR-041**: The interface MUST meet WCAG 2.1 AA for colour contrast, keyboard operation and
  labelled controls on all pages, and MUST remain usable without horizontal scrolling at tablet
  width (768 px).

**AI Assistance**

- **FR-027**: System MUST suggest a category for new tickets and a summary for descriptions
  longer than 500 words.
- **FR-028**: Analysts MUST be able to request a draft reply, view detected sentiment
  (positive/neutral/negative), and view up to 5 similar resolved tickets.
- **FR-029**: AI output MUST be advisory only; nothing AI-generated is sent to a requester or
  applied to a ticket without explicit staff action.
- **FR-030**: All ticket functions MUST remain available when AI assistance is unavailable or
  disabled by an Administrator.

**Administration & Audit**

- **FR-031**: Administrators MUST be able to create, edit, deactivate, and reactivate users;
  manage teams, team membership, categories, priorities, and SLA policies; and manage system
  settings (default team, auto-close period, SLA at-risk threshold, AI assistance on/off).
- **FR-032**: System MUST record an append-only audit entry (actor, time, action, target,
  before/after values, source — portal, email, system, or AI-suggested) for every ticket change,
  sign-in event, and administrative change.
- **FR-033**: Administrators MUST be able to search and filter the audit log; audit entries
  MUST NOT be editable or deletable by any user.

**Environment**

- **FR-034**: The complete application, including a local mail capture tool for viewing sent
  emails, MUST be startable on a single developer machine with one documented command.
- **FR-035**: A first-run setup MUST create an initial Administrator account and seed default
  priorities, categories, and an SLA policy.

### Key Entities

- **User**: A person who signs in; email, display name, role, team (staff), active flag,
  credential hash, lockout state, notification preferences.
- **Team**: A group of Analysts led by one or more Team Leads; owns a ticket queue and
  categories.
- **Ticket**: A service request; reference, title, description, category, priority, status,
  requester, assignee, team, source (portal/email), SLA due times, timestamps.
- **Comment**: A message on a ticket; author, body, visibility (public/internal), source,
  timestamp, attachments.
- **Attachment**: A file attached to a ticket or comment; name, type, size, uploader.
- **Category**: A classification of tickets; name, owning team, active flag.
- **SLA Policy**: Response/resolution targets per priority, business hours, holidays,
  effective dates.
- **Audit Entry**: Immutable record of an action; actor, time, action, target, before/after,
  source.
- **AI Suggestion**: A generated suggestion for a ticket; type (category, summary, reply,
  sentiment, similar), content, confidence, outcome (accepted/edited/ignored), reviewer.
- **Notification**: A message sent to a user about a ticket event; recipient, channel, event,
  sent time, delivery status.
- **Inbound Email**: A received message; unique message identifier, sender, subject, processing
  result, linked ticket.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A first-time Requester can sign in and submit a complete request in under 3
  minutes without assistance.
- **SC-002**: 95% of ticket list, ticket detail, and dashboard views load in under 2 seconds
  with 50 concurrent users and 50,000 tickets in a local environment.
- **SC-003**: 100% of ticket state changes, assignments, and administrative actions appear in
  the audit log with actor and timestamp.
- **SC-004**: 100% of emails sent to the support mailbox result in exactly one ticket or
  comment within 2 minutes of arrival.
- **SC-005**: Dashboard totals match the filtered ticket list exactly for every dashboard and
  filter combination tested.
- **SC-006**: Analysts accept the AI-suggested category (unchanged) for at least 70% of new
  tickets during acceptance testing.
- **SC-007**: With AI assistance disabled, every non-AI acceptance scenario still passes.
- **SC-008**: Zero cases in security testing where a user views or modifies a ticket or
  function outside their role's permissions.
- **SC-009**: A new developer can start the full application locally and sign in as the seeded
  Administrator within 15 minutes of following the setup guide.
- **SC-010**: For every Home summary tile, the number shown equals the total of the list it
  opens, in 100% of tested combinations of ticket states and SLA conditions.
- **SC-011**: Automated accessibility checks report zero serious or critical WCAG 2.1 A/AA
  violations on the sign-in, ticket, queue, dashboard and administration pages.
- **SC-012**: An Analyst can go from signing in to working on an unassigned ticket (assigned to
  themselves) in two clicks from the Home page.

## Assumptions

- Hosting is a local machine only for this release; public internet exposure, high
  availability, and cloud deployment are out of scope, but nothing should prevent a later
  move to a hosted container platform.
- Authentication is local email/password only; single sign-on, social login, and multi-factor
  authentication are out of scope for this release.
- Each user holds exactly one role; staff belong to exactly one team.
- Default priorities are P1 (Critical) to P4 (Low) with default SLA targets: P1 respond 1h /
  resolve 4h, P2 4h / 1 business day, P3 1 business day / 3 business days, P4 2 business days /
  5 business days; P1 targets run 24×7 (calendar hours), P2–P4 run in business hours;
  Administrators can change them.
- Business hours default to Monday–Friday, 09:00–17:00 in a single configured time zone.
- Outbound email in the local environment is captured by a local mail tool rather than
  delivered to real inboxes; inbound email is simulated via the same local tooling.
- AI assistance uses a cloud AI service that requires credentials; when credentials are absent
  the application runs with AI features disabled.
- The web application targets current desktop versions of Chrome, Edge, and Firefox and is
  usable on tablet-width screens; native mobile apps are out of scope.
- The interface is English-only for this release.
- Visual design direction: the React brand palette (charcoal `#23272F`, React cyan `#61DAFB`,
  React blue `#087EA4`), with cyan used only as an accent on dark surfaces and a deeper shade of
  the blue for text so contrast requirements (FR-041) are met. Internal technical identifiers
  (database names, cookie names, mailbox domain) keep the original "srmp" prefix; renaming them
  is out of scope because it would invalidate existing sessions and data.
- Ticket and audit data are retained indefinitely in this release; archival policy is deferred.
