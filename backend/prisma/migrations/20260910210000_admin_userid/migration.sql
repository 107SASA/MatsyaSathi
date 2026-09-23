-- Login identity is a dedicated userId (not email). Existing rows keep their
-- email as optional contact data; userId is backfilled from the email local-part.

ALTER TABLE "AdminUser" ADD COLUMN "userId" TEXT;

UPDATE "AdminUser"
SET "userId" = lower(split_part("email", '@', 1))
WHERE "userId" IS NULL AND "email" IS NOT NULL;

UPDATE "AdminUser" u
SET "userId" = u."userId" || '-' || left(u."id", 6)
WHERE u."id" IN (
  SELECT id FROM (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY "userId" ORDER BY "createdAt") AS rn
    FROM "AdminUser"
    WHERE "userId" IS NOT NULL
  ) t
  WHERE rn > 1
);

ALTER TABLE "AdminUser" ALTER COLUMN "userId" SET NOT NULL;
CREATE UNIQUE INDEX "AdminUser_userId_key" ON "AdminUser"("userId");

ALTER TABLE "AdminUser" ALTER COLUMN "email" DROP NOT NULL;
