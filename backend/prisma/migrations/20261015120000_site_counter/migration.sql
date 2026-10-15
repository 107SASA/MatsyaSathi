-- Website visitor counter (matsyasathi.ai). One row per counter key.
-- CreateTable
CREATE TABLE "SiteCounter" (
    "key" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteCounter_pkey" PRIMARY KEY ("key")
);

-- Start the website counter at zero so the endpoint only ever UPDATEs.
INSERT INTO "SiteCounter" ("key", "value", "updatedAt") VALUES ('website-visits', 0, CURRENT_TIMESTAMP);

-- ---------------------------------------------------------------------------
-- Row level security (hand-written). Admin / SERVICE only: the public website
-- never reaches this table directly; /site-visits runs as SERVICE.
-- ---------------------------------------------------------------------------
ALTER TABLE "SiteCounter" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SiteCounter" FORCE ROW LEVEL SECURITY;

CREATE POLICY site_counter_admin ON "SiteCounter"
  FOR ALL
  USING (app_is_admin())
  WITH CHECK (app_is_admin());
