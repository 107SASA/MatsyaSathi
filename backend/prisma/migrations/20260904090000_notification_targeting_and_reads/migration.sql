-- AlterTable: geo-targeting + sent-history snapshot on Notification
ALTER TABLE "Notification" ADD COLUMN     "state" TEXT,
ADD COLUMN     "district" TEXT,
ADD COLUMN     "sentCount" INTEGER;

-- CreateTable: per-farmer in-app read receipts
CREATE TABLE "NotificationRead" (
    "notificationId" TEXT NOT NULL,
    "farmerId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationRead_pkey" PRIMARY KEY ("notificationId","farmerId")
);

-- CreateIndex
CREATE INDEX "NotificationRead_farmerId_idx" ON "NotificationRead"("farmerId");

-- CreateIndex
CREATE INDEX "Notification_state_district_idx" ON "Notification"("state", "district");

-- AddForeignKey
ALTER TABLE "NotificationRead" ADD CONSTRAINT "NotificationRead_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationRead" ADD CONSTRAINT "NotificationRead_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
