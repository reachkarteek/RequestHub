-- 0003_sla: one-time SLA events, open-ticket due index
-- CreateEnum
CREATE TYPE "SlaEventType" AS ENUM ('AT_RISK', 'BREACHED');

-- CreateEnum
CREATE TYPE "SlaTargetKind" AS ENUM ('RESPONSE', 'RESOLUTION');

-- CreateTable
CREATE TABLE "sla_events" (
    "id" BIGSERIAL NOT NULL,
    "ticket_id" UUID NOT NULL,
    "type" "SlaEventType" NOT NULL,
    "target" "SlaTargetKind" NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sla_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sla_events_ticket_id_type_target_key" ON "sla_events"("ticket_id", "type", "target");

-- AddForeignKey
ALTER TABLE "sla_events" ADD CONSTRAINT "sla_events_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- SLA monitor scans open tickets by due time
CREATE INDEX "tickets_open_resolution_due_idx" ON "tickets" ("resolution_due_at") WHERE "status" NOT IN ('RESOLVED', 'CLOSED');
