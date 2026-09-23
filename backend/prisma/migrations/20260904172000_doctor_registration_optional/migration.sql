-- Registration number is no longer collected on the add-doctor form.
ALTER TABLE "Doctor" ALTER COLUMN "registrationNumber" DROP NOT NULL;
