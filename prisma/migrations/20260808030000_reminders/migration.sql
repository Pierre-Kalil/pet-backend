CREATE TABLE "reminders" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "petId" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT,
    "subject" TEXT NOT NULL,
    "triggerAt" DATETIME NOT NULL,
    "recurrence" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "state" TEXT NOT NULL DEFAULT 'EXACT',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "reminders_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "reminders_petId_fkey" FOREIGN KEY ("petId") REFERENCES "pets" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "notification_history" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reminderId" TEXT NOT NULL,
    "petId" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT,
    "occurrenceAt" DATETIME NOT NULL,
    "state" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notification_history_reminderId_fkey" FOREIGN KEY ("reminderId") REFERENCES "reminders" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "notification_history_petId_fkey" FOREIGN KEY ("petId") REFERENCES "pets" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "reminders_accountId_id_idx" ON "reminders"("accountId", "id");
CREATE INDEX "reminders_active_triggerAt_idx" ON "reminders"("active", "triggerAt");
CREATE INDEX "reminders_petId_idx" ON "reminders"("petId");
CREATE UNIQUE INDEX "notification_history_reminderId_occurrenceAt_key" ON "notification_history"("reminderId", "occurrenceAt");
CREATE INDEX "notification_history_petId_occurrenceAt_idx" ON "notification_history"("petId", "occurrenceAt");
