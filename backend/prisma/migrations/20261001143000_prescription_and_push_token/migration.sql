-- Consultation prescriptions stored in the S3 bucket, and the farmer's
-- Expo push token so admin broadcasts still arrive when the app is closed.

ALTER TABLE "Enquiry" ADD COLUMN "prescriptionUrl" TEXT;
ALTER TABLE "Enquiry" ADD COLUMN "prescriptionFileName" TEXT;
ALTER TABLE "Enquiry" ADD COLUMN "prescribedAt" TIMESTAMP(3);

ALTER TABLE "Farmer" ADD COLUMN "pushToken" TEXT;

CREATE UNIQUE INDEX "Farmer_pushToken_key" ON "Farmer"("pushToken");
