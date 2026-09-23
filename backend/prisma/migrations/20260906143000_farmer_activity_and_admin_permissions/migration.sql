-- Per-farmer tutorial views (learning activity on the farmer profile).
CREATE TABLE "TutorialView" (
    "farmerId" TEXT NOT NULL,
    "tutorialId" TEXT NOT NULL,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TutorialView_pkey" PRIMARY KEY ("farmerId","tutorialId")
);

CREATE INDEX "TutorialView_farmerId_idx" ON "TutorialView"("farmerId");
CREATE INDEX "TutorialView_tutorialId_idx" ON "TutorialView"("tutorialId");
CREATE INDEX "TutorialView_viewedAt_idx" ON "TutorialView"("viewedAt");

ALTER TABLE "TutorialView" ADD CONSTRAINT "TutorialView_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TutorialView" ADD CONSTRAINT "TutorialView_tutorialId_fkey" FOREIGN KEY ("tutorialId") REFERENCES "Tutorial"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Per-admin sidebar module permissions.
ALTER TABLE "AdminUser" ADD COLUMN "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
