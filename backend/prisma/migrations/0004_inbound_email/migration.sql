-- 0004_inbound_email: email intake log with idempotency
-- CreateEnum
CREATE TYPE "InboundEmailResult" AS ENUM ('TICKET_CREATED', 'COMMENT_ADDED', 'REJECTED_UNKNOWN_SENDER', 'REJECTED_INVALID', 'DUPLICATE');

-- CreateTable
CREATE TABLE "inbound_emails" (
    "id" UUID NOT NULL,
    "message_id" TEXT NOT NULL,
    "from_address" TEXT NOT NULL,
    "subject" TEXT,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "result" "InboundEmailResult" NOT NULL,
    "ticket_id" UUID,
    "comment_id" UUID,
    "error" TEXT,

    CONSTRAINT "inbound_emails_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inbound_emails_message_id_idx" ON "inbound_emails"("message_id");

-- CreateIndex
CREATE INDEX "inbound_emails_received_at_idx" ON "inbound_emails"("received_at");

-- AddForeignKey
ALTER TABLE "inbound_emails" ADD CONSTRAINT "inbound_emails_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Idempotency (FR-022): one processed row per Message-ID; DUPLICATE rows are log-only
CREATE UNIQUE INDEX "inbound_emails_message_id_processed_key" ON "inbound_emails" ("message_id") WHERE "result" <> 'DUPLICATE';
