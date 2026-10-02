-- WhatsApp attachments (photos, videos, voice notes, documents) on inbox
-- messages, both from farmers and sent by agents. Files live privately in the
-- S3 bucket and are served to admins through the authenticated inbox API.

CREATE TYPE "MessageMediaType" AS ENUM ('IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT', 'STICKER');

ALTER TABLE "Message" ADD COLUMN "mediaType" "MessageMediaType";
ALTER TABLE "Message" ADD COLUMN "mediaMime" TEXT;
ALTER TABLE "Message" ADD COLUMN "mediaFileName" TEXT;
ALTER TABLE "Message" ADD COLUMN "mediaSize" INTEGER;
ALTER TABLE "Message" ADD COLUMN "mediaKey" TEXT;
ALTER TABLE "Message" ADD COLUMN "waMediaId" TEXT;
ALTER TABLE "Message" ADD COLUMN "mediaFailed" BOOLEAN NOT NULL DEFAULT false;
