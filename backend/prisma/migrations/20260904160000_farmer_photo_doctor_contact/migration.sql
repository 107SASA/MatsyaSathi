-- Optional farmer profile photo (Drive / HTTPS URL).
ALTER TABLE "Farmer" ADD COLUMN "photoUrl" TEXT;

-- Doctor contact + verification (existing rows stay unverified until an admin edits them).
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

ALTER TABLE "Doctor" ADD COLUMN "phone" TEXT;
ALTER TABLE "Doctor" ADD COLUMN "email" TEXT;
ALTER TABLE "Doctor" ADD COLUMN "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'VERIFIED';
