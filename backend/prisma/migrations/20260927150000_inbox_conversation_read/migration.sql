-- Shared inbox: per-admin read receipts for WhatsApp conversations.
-- Same pattern as AdminAlertRead: an admin sees and writes only their own
-- receipts; SERVICE (jobs / webhook) may touch any. Never USING (true).

-- CreateTable
CREATE TABLE "ConversationRead" (
    "conversationId" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationRead_pkey" PRIMARY KEY ("conversationId","adminId")
);

-- CreateIndex
CREATE INDEX "ConversationRead_adminId_idx" ON "ConversationRead"("adminId");

-- AddForeignKey
ALTER TABLE "ConversationRead" ADD CONSTRAINT "ConversationRead_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationRead" ADD CONSTRAINT "ConversationRead_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "AdminUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Row level security (hand-written). Modelled on admin_alert_read_receipt.
-- ---------------------------------------------------------------------------
ALTER TABLE "ConversationRead" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ConversationRead" FORCE ROW LEVEL SECURITY;

CREATE POLICY conversation_read_receipt_read ON "ConversationRead"
  FOR SELECT
  USING (
    app_role() = 'SERVICE'
    OR (app_is_admin() AND "adminId" = app_user_id())
  );

CREATE POLICY conversation_read_receipt_write ON "ConversationRead"
  FOR ALL
  USING (
    app_role() = 'SERVICE'
    OR (app_is_admin() AND "adminId" = app_user_id())
  )
  WITH CHECK (
    app_role() = 'SERVICE'
    OR (app_is_admin() AND "adminId" = app_user_id())
  );
