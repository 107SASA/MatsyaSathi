-- Audit trail table + PostgreSQL RLS on every table.
-- Tenant-data policies never use USING (true). Session claims are set by the
-- API via SET LOCAL (app.role, app.user_id, app.farmer_id, app.phone,
-- app.login_user_id). FORCE RLS so the table owner (Prisma) is also bound.

CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorRole" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "summary" TEXT,
    "requestId" TEXT,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");
CREATE INDEX "AuditLog_actorId_idx" ON "AuditLog"("actorId");
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

CREATE OR REPLACE FUNCTION app_role() RETURNS text
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT COALESCE(NULLIF(current_setting('app.role', true), ''), 'ANON')
$$;

CREATE OR REPLACE FUNCTION app_is_admin() RETURNS boolean
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT app_role() IN ('SUPER_ADMIN', 'SUPPORT_STAFF', 'SERVICE')
$$;

CREATE OR REPLACE FUNCTION app_farmer_id() RETURNS text
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT COALESCE(current_setting('app.farmer_id', true), '')
$$;

CREATE OR REPLACE FUNCTION app_user_id() RETURNS text
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT COALESCE(current_setting('app.user_id', true), '')
$$;

CREATE OR REPLACE FUNCTION app_phone() RETURNS text
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT COALESCE(current_setting('app.phone', true), '')
$$;

CREATE OR REPLACE FUNCTION app_login_user_id() RETURNS text
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT COALESCE(current_setting('app.login_user_id', true), '')
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'Farmer',
    'Doctor',
    'Category',
    'DoctorCategory',
    'Enquiry',
    'Tutorial',
    'TutorialResource',
    'TutorialView',
    'Notification',
    'NotificationRead',
    'AdminUser',
    'AdminAlert',
    'AdminAlertRead',
    'AdminRoleProfile',
    'FarmerIssue',
    'OtpCode',
    'AuditLog'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- Farmer (tenant)
-- ---------------------------------------------------------------------------
CREATE POLICY farmer_access ON "Farmer"
  FOR ALL
  USING (
    app_is_admin()
    OR (app_role() = 'FARMER' AND (
      id = app_farmer_id()
      OR (app_phone() <> '' AND phone = app_phone())
    ))
    OR (app_role() IN ('ANON', 'AUTH') AND app_phone() <> '' AND phone = app_phone())
  )
  WITH CHECK (
    app_is_admin()
    OR (app_role() = 'FARMER' AND (
      id = app_farmer_id()
      OR (app_phone() <> '' AND phone = app_phone())
    ))
    OR (app_role() IN ('ANON', 'AUTH') AND app_phone() <> '' AND phone = app_phone())
  );

-- ---------------------------------------------------------------------------
-- Doctor / Category / Tutorial — catalog. Public read of live rows; admin write.
-- Not tenant tables. USING is role-gated, never true.
-- ---------------------------------------------------------------------------
CREATE POLICY doctor_read ON "Doctor"
  FOR SELECT
  USING (
    app_is_admin()
    OR (app_role() IN ('ANON', 'AUTH', 'FARMER') AND "isActive" = true)
  );

CREATE POLICY doctor_write ON "Doctor"
  FOR ALL
  USING (app_is_admin())
  WITH CHECK (app_is_admin());

CREATE POLICY category_read ON "Category"
  FOR SELECT
  USING (app_role() IN ('ANON', 'AUTH', 'FARMER', 'SUPER_ADMIN', 'SUPPORT_STAFF', 'SERVICE'));

CREATE POLICY category_write ON "Category"
  FOR ALL
  USING (
    app_is_admin()
    OR (app_role() = 'FARMER' AND slug = 'general')
  )
  WITH CHECK (
    app_is_admin()
    OR (app_role() = 'FARMER' AND slug = 'general')
  );

CREATE POLICY doctor_category_read ON "DoctorCategory"
  FOR SELECT
  USING (app_role() IN ('ANON', 'AUTH', 'FARMER', 'SUPER_ADMIN', 'SUPPORT_STAFF', 'SERVICE'));

CREATE POLICY doctor_category_write ON "DoctorCategory"
  FOR ALL
  USING (app_is_admin())
  WITH CHECK (app_is_admin());

CREATE POLICY tutorial_read ON "Tutorial"
  FOR SELECT
  USING (app_role() IN ('ANON', 'AUTH', 'FARMER', 'SUPER_ADMIN', 'SUPPORT_STAFF', 'SERVICE'));

CREATE POLICY tutorial_write ON "Tutorial"
  FOR ALL
  USING (app_is_admin())
  WITH CHECK (app_is_admin());

-- Farmers increment Tutorial.views when they open a lesson (API-only column).
CREATE POLICY tutorial_farmer_view_touch ON "Tutorial"
  FOR UPDATE
  USING (app_role() = 'FARMER')
  WITH CHECK (app_role() = 'FARMER');

CREATE POLICY tutorial_resource_read ON "TutorialResource"
  FOR SELECT
  USING (app_role() IN ('ANON', 'AUTH', 'FARMER', 'SUPER_ADMIN', 'SUPPORT_STAFF', 'SERVICE'));

CREATE POLICY tutorial_resource_write ON "TutorialResource"
  FOR ALL
  USING (app_is_admin())
  WITH CHECK (app_is_admin());

-- ---------------------------------------------------------------------------
-- Enquiry / FarmerIssue / TutorialView / NotificationRead (tenant)
-- ---------------------------------------------------------------------------
-- Ownership is JWT farmerId, or the Farmer row for app.phone (onboarding
-- tokens may not carry farmerId until the next login).
CREATE POLICY enquiry_access ON "Enquiry"
  FOR ALL
  USING (
    app_is_admin()
    OR (app_role() = 'FARMER' AND (
      "farmerId" = app_farmer_id()
      OR (app_phone() <> '' AND "farmerId" IN (SELECT id FROM "Farmer" WHERE phone = app_phone()))
    ))
  )
  WITH CHECK (
    app_is_admin()
    OR (app_role() = 'FARMER' AND (
      "farmerId" = app_farmer_id()
      OR (app_phone() <> '' AND "farmerId" IN (SELECT id FROM "Farmer" WHERE phone = app_phone()))
    ))
  );

CREATE POLICY farmer_issue_access ON "FarmerIssue"
  FOR ALL
  USING (
    app_is_admin()
    OR (app_role() = 'FARMER' AND (
      "farmerId" = app_farmer_id()
      OR (app_phone() <> '' AND "farmerId" IN (SELECT id FROM "Farmer" WHERE phone = app_phone()))
    ))
  )
  WITH CHECK (
    app_is_admin()
    OR (app_role() = 'FARMER' AND (
      "farmerId" = app_farmer_id()
      OR (app_phone() <> '' AND "farmerId" IN (SELECT id FROM "Farmer" WHERE phone = app_phone()))
    ))
  );

CREATE POLICY tutorial_view_access ON "TutorialView"
  FOR ALL
  USING (
    app_is_admin()
    OR (app_role() = 'FARMER' AND (
      "farmerId" = app_farmer_id()
      OR (app_phone() <> '' AND "farmerId" IN (SELECT id FROM "Farmer" WHERE phone = app_phone()))
    ))
  )
  WITH CHECK (
    app_is_admin()
    OR (app_role() = 'FARMER' AND (
      "farmerId" = app_farmer_id()
      OR (app_phone() <> '' AND "farmerId" IN (SELECT id FROM "Farmer" WHERE phone = app_phone()))
    ))
  );

CREATE POLICY notification_read_access ON "NotificationRead"
  FOR ALL
  USING (
    app_is_admin()
    OR (app_role() = 'FARMER' AND (
      "farmerId" = app_farmer_id()
      OR (app_phone() <> '' AND "farmerId" IN (SELECT id FROM "Farmer" WHERE phone = app_phone()))
    ))
  )
  WITH CHECK (
    app_is_admin()
    OR (app_role() = 'FARMER' AND (
      "farmerId" = app_farmer_id()
      OR (app_phone() <> '' AND "farmerId" IN (SELECT id FROM "Farmer" WHERE phone = app_phone()))
    ))
  );

-- Broadcast copy is not tenant-PII; farmers may read, admins write.
CREATE POLICY notification_read ON "Notification"
  FOR SELECT
  USING (app_role() IN ('ANON', 'AUTH', 'FARMER', 'SUPER_ADMIN', 'SUPPORT_STAFF', 'SERVICE'));

CREATE POLICY notification_write ON "Notification"
  FOR ALL
  USING (app_is_admin())
  WITH CHECK (app_is_admin());

-- ---------------------------------------------------------------------------
-- Admin users / roles (tenant). Login may SELECT only the matching userId.
-- ---------------------------------------------------------------------------
CREATE POLICY admin_user_access ON "AdminUser"
  FOR ALL
  USING (
    app_is_admin()
    OR id = app_user_id()
    OR (app_role() = 'AUTH' AND app_login_user_id() <> '' AND "userId" = app_login_user_id())
  )
  WITH CHECK (
    app_is_admin()
    OR id = app_user_id()
  );

CREATE POLICY admin_role_profile_access ON "AdminRoleProfile"
  FOR ALL
  USING (app_is_admin() OR id IN (
    SELECT "roleProfileId" FROM "AdminUser"
    WHERE id = app_user_id() AND "roleProfileId" IS NOT NULL
  ))
  WITH CHECK (app_is_admin());

CREATE POLICY admin_alert_read ON "AdminAlert"
  FOR SELECT
  USING (app_is_admin());

CREATE POLICY admin_alert_insert ON "AdminAlert"
  FOR INSERT
  WITH CHECK (app_role() IN ('FARMER', 'SUPER_ADMIN', 'SUPPORT_STAFF', 'SERVICE'));

CREATE POLICY admin_alert_read_receipt ON "AdminAlertRead"
  FOR ALL
  USING (app_is_admin() AND "adminId" = app_user_id())
  WITH CHECK (app_is_admin() AND "adminId" = app_user_id());

-- ---------------------------------------------------------------------------
-- OTP (tenant by phone). Unauthenticated AUTH role, scoped to app.phone.
-- ---------------------------------------------------------------------------
CREATE POLICY otp_access ON "OtpCode"
  FOR ALL
  USING (
    app_is_admin()
    OR (app_role() IN ('ANON', 'AUTH') AND app_phone() <> '' AND phone = app_phone())
  )
  WITH CHECK (
    app_is_admin()
    OR (app_role() IN ('ANON', 'AUTH') AND app_phone() <> '' AND phone = app_phone())
  );

-- ---------------------------------------------------------------------------
-- Audit log: insert for authenticated actors; read for admins.
-- ---------------------------------------------------------------------------
CREATE POLICY audit_log_insert ON "AuditLog"
  FOR INSERT
  WITH CHECK (app_role() IN ('FARMER', 'SUPER_ADMIN', 'SUPPORT_STAFF', 'SERVICE', 'AUTH'));

CREATE POLICY audit_log_read ON "AuditLog"
  FOR SELECT
  USING (app_is_admin());
