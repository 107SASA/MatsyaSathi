-- Pre-imported farmer roster (name + phone only), used to pre-fill the
-- onboarding form and to report on how many imported contacts signed up.
--
-- These rows are deliberately NOT Farmer rows: a Farmer row is what makes
-- verifyOtp treat someone as already registered, so importing into Farmer
-- would skip onboarding entirely (and is impossible anyway — Farmer has seven
-- further NOT NULL columns). Contacts register exactly like new users.
--
-- RLS: Prisma does not add row-level security to new tables, and the policy
-- bootstrap in 20260912140000_security_rls_audit works off a hard-coded table
-- list, so ENABLE + FORCE + a policy are written by hand here. Without them
-- this table would be the only one in the database readable by ANON.

CREATE TABLE "FarmerContact" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "source" TEXT,
    "convertedFarmerId" TEXT,
    "convertedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FarmerContact_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FarmerContact_phone_key" ON "FarmerContact"("phone");
CREATE UNIQUE INDEX "FarmerContact_convertedFarmerId_key" ON "FarmerContact"("convertedFarmerId");
CREATE INDEX "FarmerContact_convertedFarmerId_idx" ON "FarmerContact"("convertedFarmerId");

-- SET NULL, not CASCADE: deleting a farmer must not delete the roster row we
-- imported, it just stops being a conversion.
ALTER TABLE "FarmerContact"
  ADD CONSTRAINT "FarmerContact_convertedFarmerId_fkey"
  FOREIGN KEY ("convertedFarmerId") REFERENCES "Farmer"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
-- FORCE is required because the API connects as the table owner, which would
-- otherwise bypass RLS. RLS is default-deny, so the policy below is what keeps
-- the table usable at all.
ALTER TABLE "FarmerContact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FarmerContact" FORCE ROW LEVEL SECURITY;

-- Admins and CLI/service scripts (the importer) get full access. A caller
-- holding a verified phone claim may touch only their own row: role AUTH
-- covers POST /auth/otp/verify (the name lookup), role FARMER covers
-- POST /farmers/me (stamping the conversion). Mirrors farmer_access; never
-- USING (true).
CREATE POLICY farmer_contact_access ON "FarmerContact"
  FOR ALL
  USING (
    app_is_admin()
    OR (app_role() IN ('AUTH', 'FARMER') AND app_phone() <> '' AND phone = app_phone())
  )
  WITH CHECK (
    app_is_admin()
    OR (app_role() IN ('AUTH', 'FARMER') AND app_phone() <> '' AND phone = app_phone())
  );
