-- Custom / named admin roles. Users inherit module permissions from a profile.
CREATE TABLE "AdminRoleProfile" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "privilege" "AdminRole" NOT NULL DEFAULT 'SUPPORT_STAFF',
    "permissions" TEXT[] NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminRoleProfile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AdminRoleProfile_name_key" ON "AdminRoleProfile"("name");
CREATE UNIQUE INDEX "AdminRoleProfile_slug_key" ON "AdminRoleProfile"("slug");

INSERT INTO "AdminRoleProfile" ("id", "name", "slug", "isSystem", "privilege", "permissions", "updatedAt")
VALUES
  (
    'role_super_admin',
    'Super Admin',
    'super-admin',
    true,
    'SUPER_ADMIN',
    ARRAY['dashboard','farmers','doctors','categories','enquiries','tutorials','notifications','reports','admin-users']::TEXT[],
    CURRENT_TIMESTAMP
  ),
  (
    'role_support_staff',
    'Support Staff',
    'support-staff',
    true,
    'SUPPORT_STAFF',
    ARRAY['dashboard','farmers','doctors','categories','enquiries','tutorials','notifications']::TEXT[],
    CURRENT_TIMESTAMP
  );

ALTER TABLE "AdminUser" ADD COLUMN "roleProfileId" TEXT;

UPDATE "AdminUser" SET "roleProfileId" = 'role_super_admin' WHERE "role" = 'SUPER_ADMIN';
UPDATE "AdminUser" SET "roleProfileId" = 'role_support_staff' WHERE "role" = 'SUPPORT_STAFF' AND "roleProfileId" IS NULL;

ALTER TABLE "AdminUser" ADD CONSTRAINT "AdminUser_roleProfileId_fkey"
  FOREIGN KEY ("roleProfileId") REFERENCES "AdminRoleProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "AdminUser_roleProfileId_idx" ON "AdminUser"("roleProfileId");
