-- Performance fixture (SC-002): adds 50,000 tickets spread over 180 days across all teams,
-- categories, priorities and statuses. Run against a disposable database:
--   docker compose exec -T postgres psql -U srmp -d srmp < scripts/perf/seed-50k.sql
\set ON_ERROR_STOP on
BEGIN;
WITH requesters AS (
  SELECT array_agg(id) AS ids FROM users WHERE role = 'REQUESTER' AND status = 'ACTIVE'
), staff AS (
  SELECT array_agg(id) AS ids FROM users WHERE role = 'ANALYST' AND status = 'ACTIVE'
), cats AS (
  SELECT array_agg(id) AS ids, array_agg(team_id) AS teams FROM categories WHERE active
), pol AS (
  SELECT id FROM sla_policies WHERE is_active LIMIT 1
), src AS (
  SELECT g,
         now() - (random() * interval '180 days') AS created,
         1 + floor(random() * 4)::int AS prio,
         1 + floor(random() * (SELECT cardinality(ids) FROM cats))::int AS ci,
         (ARRAY['NEW','ASSIGNED','IN_PROGRESS','PENDING_USER','RESOLVED','CLOSED','CLOSED','CLOSED'])[1 + floor(random() * 8)::int] AS st
  FROM generate_series(1, 50000) g
)
INSERT INTO tickets (id, reference, title, description, status, priority_id, category_id, team_id, requester_id,
                     assignee_id, source, sla_policy_id, response_due_at, resolution_due_at, first_responded_at,
                     resolved_at, closed_at, created_at, updated_at)
SELECT gen_random_uuid(),
       'SR-' || lpad(nextval('ticket_reference_seq')::text, 6, '0'),
       'Perf ticket ' || g || ' ' || (ARRAY['VPN','printer','laptop','email','access','network'])[1 + g % 6],
       'Generated for performance testing. Item ' || g,
       st::"TicketStatus", prio, (SELECT ids[ci] FROM cats), (SELECT teams[ci] FROM cats),
       (SELECT ids[1 + floor(random() * cardinality(ids))::int] FROM requesters),
       CASE WHEN st = 'NEW' THEN NULL ELSE (SELECT ids[1 + floor(random() * cardinality(ids))::int] FROM staff) END,
       'PORTAL', (SELECT id FROM pol),
       created + interval '4 hours', created + interval '2 days',
       CASE WHEN st = 'NEW' THEN NULL ELSE created + interval '2 hours' END,
       CASE WHEN st IN ('RESOLVED','CLOSED') THEN created + (random() * interval '3 days') END,
       CASE WHEN st = 'CLOSED' THEN created + interval '4 days' END,
       created, created
FROM src;
COMMIT;
ANALYZE tickets;
SELECT count(*) AS tickets FROM tickets;
