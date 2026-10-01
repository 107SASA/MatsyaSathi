-- Link a doctor enquiry to the WhatsApp conversation it continued in.
--
-- RLS: no policy change needed. "Enquiry" already has ENABLE + FORCE RLS and
-- the row-level enquiry_access policy (FOR ALL, admin/SERVICE or the owning
-- farmer), which covers every column including this one. The link is written
-- only by the webhook running as SERVICE; createEnquirySchema is .strict(), so
-- a farmer cannot supply conversationId. The FK target "Conversation" stays
-- admin/SERVICE-only under its own policies.

-- AlterTable
ALTER TABLE "Enquiry" ADD COLUMN     "conversationId" TEXT;

-- CreateIndex
CREATE INDEX "Enquiry_conversationId_idx" ON "Enquiry"("conversationId");

-- AddForeignKey
ALTER TABLE "Enquiry" ADD CONSTRAINT "Enquiry_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
