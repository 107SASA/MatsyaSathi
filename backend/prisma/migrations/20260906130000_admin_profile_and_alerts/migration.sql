-- Admin profile fields (display name + console preferences).
ALTER TABLE "AdminUser" ADD COLUMN "name" TEXT;
ALTER TABLE "AdminUser" ADD COLUMN "language" TEXT NOT NULL DEFAULT 'en';
ALTER TABLE "AdminUser" ADD COLUMN "emailNotifications" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AdminUser" ADD COLUMN "pushNotifications" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AdminUser" ADD COLUMN "smsAlerts" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AdminUser" ADD COLUMN "darkMode" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AdminUser" ADD COLUMN "autoRefresh" BOOLEAN NOT NULL DEFAULT true;

-- Shared admin inbox + per-admin read receipts.
CREATE TYPE "AdminAlertType" AS ENUM (
  'CONSULTATION',
  'FARMER_REGISTERED',
  'ENQUIRY_UPDATED',
  'LEARNING_UPLOADED',
  'FARMER_ISSUE',
  'SYSTEM'
);

CREATE TABLE "AdminAlert" (
    "id" TEXT NOT NULL,
    "type" "AdminAlertType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "linkPath" TEXT,
    "entityId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAlert_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AdminAlert_createdAt_idx" ON "AdminAlert"("createdAt");
CREATE INDEX "AdminAlert_type_idx" ON "AdminAlert"("type");

CREATE TABLE "AdminAlertRead" (
    "alertId" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAlertRead_pkey" PRIMARY KEY ("alertId","adminId")
);

CREATE INDEX "AdminAlertRead_adminId_idx" ON "AdminAlertRead"("adminId");

ALTER TABLE "AdminAlertRead" ADD CONSTRAINT "AdminAlertRead_alertId_fkey"
  FOREIGN KEY ("alertId") REFERENCES "AdminAlert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AdminAlertRead" ADD CONSTRAINT "AdminAlertRead_adminId_fkey"
  FOREIGN KEY ("adminId") REFERENCES "AdminUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Farmer-submitted issues from Help & Support.
CREATE TABLE "FarmerIssue" (
    "id" TEXT NOT NULL,
    "farmerId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FarmerIssue_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FarmerIssue_farmerId_idx" ON "FarmerIssue"("farmerId");
CREATE INDEX "FarmerIssue_createdAt_idx" ON "FarmerIssue"("createdAt");

ALTER TABLE "FarmerIssue" ADD CONSTRAINT "FarmerIssue_farmerId_fkey"
  FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
