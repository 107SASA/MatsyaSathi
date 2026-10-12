-- Broadcasts can reach imported (unregistered) FarmerContact rows; contacts get
-- their own WhatsApp opt-out. The sentAt index backs the daily-limit pacing query.
-- AlterTable
ALTER TABLE "FarmerContact" ADD COLUMN     "whatsappOptOutAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "WhatsAppBroadcast" ADD COLUMN     "contactSource" TEXT,
ADD COLUMN     "includeContacts" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "WhatsAppBroadcastRecipient" ADD COLUMN     "contactId" TEXT;

-- CreateIndex
CREATE INDEX "WhatsAppBroadcastRecipient_contactId_idx" ON "WhatsAppBroadcastRecipient"("contactId");

-- CreateIndex
CREATE INDEX "WhatsAppBroadcastRecipient_sentAt_idx" ON "WhatsAppBroadcastRecipient"("sentAt");

-- AddForeignKey
ALTER TABLE "WhatsAppBroadcastRecipient" ADD CONSTRAINT "WhatsAppBroadcastRecipient_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "FarmerContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

