-- AlterTable
ALTER TABLE "Farmer" ADD COLUMN     "blocked" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "Farmer_blocked_idx" ON "Farmer"("blocked");
