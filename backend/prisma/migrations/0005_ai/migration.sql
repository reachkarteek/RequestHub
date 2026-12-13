-- 0005_ai: AI suggestions and ticket embeddings (pgvector)
-- CreateEnum
CREATE TYPE "AiSuggestionType" AS ENUM ('CATEGORY', 'SUMMARY', 'REPLY_DRAFT', 'SENTIMENT', 'SIMILAR');

-- CreateEnum
CREATE TYPE "AiSuggestionOutcome" AS ENUM ('PENDING', 'ACCEPTED', 'EDITED', 'IGNORED', 'DISCARDED');

-- AlterTable
ALTER TABLE "tickets" ADD COLUMN     "embedding" vector(1536);

-- CreateTable
CREATE TABLE "ai_suggestions" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "type" "AiSuggestionType" NOT NULL,
    "content" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "prompt_version" TEXT NOT NULL,
    "outcome" "AiSuggestionOutcome" NOT NULL DEFAULT 'PENDING',
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_suggestions_ticket_id_type_idx" ON "ai_suggestions"("ticket_id", "type");

-- AddForeignKey
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Approximate nearest-neighbour search for similar tickets (cosine distance)
CREATE INDEX "tickets_embedding_hnsw_idx" ON "tickets" USING hnsw ("embedding" vector_cosine_ops);
