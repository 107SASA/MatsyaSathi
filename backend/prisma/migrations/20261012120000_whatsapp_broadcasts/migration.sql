-- WhatsApp broadcasts: send an approved Meta template to many farmers at once,
-- with per-recipient delivery tracking (matched on wamid from status webhooks)
-- and a per-farmer WhatsApp opt-out (STOP keyword / Meta error 131050).
-- CreateEnum
CREATE TYPE "BroadcastStatus" AS ENUM ('SENDING', 'PAUSED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BroadcastRecipientStatus" AS ENUM ('QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'SKIPPED');

-- AlterTable
ALTER TABLE "Farmer" ADD COLUMN     "whatsappOptOutAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "WhatsAppBroadcast" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "templateName" TEXT NOT NULL,
    "templateLanguage" TEXT NOT NULL,
    "templateCategory" TEXT NOT NULL,
    "variables" JSONB NOT NULL,
    "preview" JSONB NOT NULL,
    "audience" TEXT NOT NULL,
    "state" TEXT,
    "district" TEXT,
    "status" "BroadcastStatus" NOT NULL DEFAULT 'SENDING',
    "totalCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppBroadcast_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsAppBroadcastRecipient" (
    "id" TEXT NOT NULL,
    "broadcastId" TEXT NOT NULL,
    "farmerId" TEXT,
    "phone" TEXT NOT NULL,
    "status" "BroadcastRecipientStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "waMessageId" TEXT,
    "errorCode" INTEGER,
    "error" TEXT,
    "sentAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppBroadcastRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WhatsAppBroadcast_createdAt_idx" ON "WhatsAppBroadcast"("createdAt");

-- CreateIndex
CREATE INDEX "WhatsAppBroadcast_status_idx" ON "WhatsAppBroadcast"("status");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppBroadcastRecipient_waMessageId_key" ON "WhatsAppBroadcastRecipient"("waMessageId");

-- CreateIndex
CREATE INDEX "WhatsAppBroadcastRecipient_broadcastId_status_idx" ON "WhatsAppBroadcastRecipient"("broadcastId", "status");

-- CreateIndex
CREATE INDEX "WhatsAppBroadcastRecipient_farmerId_sentAt_idx" ON "WhatsAppBroadcastRecipient"("farmerId", "sentAt");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppBroadcastRecipient_broadcastId_phone_key" ON "WhatsAppBroadcastRecipient"("broadcastId", "phone");

-- AddForeignKey
ALTER TABLE "WhatsAppBroadcast" ADD CONSTRAINT "WhatsAppBroadcast_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppBroadcastRecipient" ADD CONSTRAINT "WhatsAppBroadcastRecipient_broadcastId_fkey" FOREIGN KEY ("broadcastId") REFERENCES "WhatsAppBroadcast"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppBroadcastRecipient" ADD CONSTRAINT "WhatsAppBroadcastRecipient_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Row level security (hand-written). Admin / SERVICE only, like Message.
-- ---------------------------------------------------------------------------
ALTER TABLE "WhatsAppBroadcast" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WhatsAppBroadcast" FORCE ROW LEVEL SECURITY;
ALTER TABLE "WhatsAppBroadcastRecipient" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WhatsAppBroadcastRecipient" FORCE ROW LEVEL SECURITY;

CREATE POLICY whatsapp_broadcast_read ON "WhatsAppBroadcast"
  FOR SELECT
  USING (app_is_admin());

CREATE POLICY whatsapp_broadcast_write ON "WhatsAppBroadcast"
  FOR ALL
  USING (app_is_admin())
  WITH CHECK (app_is_admin());

CREATE POLICY whatsapp_broadcast_recipient_read ON "WhatsAppBroadcastRecipient"
  FOR SELECT
  USING (app_is_admin());

CREATE POLICY whatsapp_broadcast_recipient_write ON "WhatsAppBroadcastRecipient"
  FOR ALL
  USING (app_is_admin())
  WITH CHECK (app_is_admin());
