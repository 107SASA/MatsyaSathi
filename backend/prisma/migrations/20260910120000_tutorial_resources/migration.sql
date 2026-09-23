-- Lessons that belong to a tutorial/course (one row for a standalone video/PDF).
CREATE TABLE "TutorialResource" (
    "id" TEXT NOT NULL,
    "tutorialId" TEXT NOT NULL,
    "title" TEXT,
    "youtubeUrl" TEXT,
    "pdfUrl" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TutorialResource_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TutorialResource_tutorialId_idx" ON "TutorialResource"("tutorialId");

ALTER TABLE "TutorialResource" ADD CONSTRAINT "TutorialResource_tutorialId_fkey" FOREIGN KEY ("tutorialId") REFERENCES "Tutorial"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "TutorialResource" ("id", "tutorialId", "title", "youtubeUrl", "pdfUrl", "sortOrder", "createdAt")
SELECT
    'res_' || "id",
    "id",
    "title",
    "youtubeUrl",
    "pdfUrl",
    0,
    CURRENT_TIMESTAMP
FROM "Tutorial"
WHERE "youtubeUrl" IS NOT NULL OR "pdfUrl" IS NOT NULL;
