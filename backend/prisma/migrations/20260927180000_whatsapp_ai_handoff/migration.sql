-- WhatsApp AI agent: human-handoff timestamp (drives the SLA alert) and a
-- dedicated admin alert type. Existing Conversation / AdminAlert RLS policies
-- already cover these columns - no policy changes.

-- AlterEnum
ALTER TYPE "AdminAlertType" ADD VALUE 'WHATSAPP_HANDOFF';

-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "handoffRequestedAt" TIMESTAMP(3);
