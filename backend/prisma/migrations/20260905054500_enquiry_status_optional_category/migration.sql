-- CreateEnum
CREATE TYPE "EnquiryStatus" AS ENUM ('PENDING', 'RESOLVED');

-- AlterTable
ALTER TABLE "Enquiry" ALTER COLUMN "categoryId" DROP NOT NULL;
ALTER TABLE "Enquiry" ADD COLUMN "status" "EnquiryStatus" NOT NULL DEFAULT 'PENDING';
ALTER TABLE "Enquiry" ADD COLUMN "resolvedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Enquiry_status_idx" ON "Enquiry"("status");
