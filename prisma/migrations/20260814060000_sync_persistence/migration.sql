-- Additive sync metadata. Existing records remain active at version one.
ALTER TABLE "pets" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "pets" ADD COLUMN "deletedAt" DATETIME;
ALTER TABLE "reminders" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "reminders" ADD COLUMN "deletedAt" DATETIME;
ALTER TABLE "sessions" ADD COLUMN "offlineUntil" DATETIME;

CREATE TABLE "account_entitlements" (
  "accountId" TEXT NOT NULL PRIMARY KEY,
  "plan" TEXT NOT NULL DEFAULT 'FREE',
  "maxPets" INTEGER NOT NULL DEFAULT 2,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "account_entitlements_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "sync_operations" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "operationId" TEXT NOT NULL,
  "installationId" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "inputHash" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "response" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sync_operations_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "sync_operations_accountId_operationId_key" ON "sync_operations" ("accountId", "operationId");
CREATE INDEX "sync_operations_accountId_installationId_sequence_idx" ON "sync_operations" ("accountId", "installationId", "sequence");

CREATE TABLE "installation_sequences" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "installationId" TEXT NOT NULL,
  "lastSequence" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "installation_sequences_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "installation_sequences_accountId_installationId_key" ON "installation_sequences" ("accountId", "installationId");

CREATE TABLE "change_logs" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "resourceType" TEXT NOT NULL,
  "resourceId" TEXT NOT NULL,
  "operation" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "payload" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "change_logs_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "change_logs_accountId_sequence_key" ON "change_logs" ("accountId", "sequence");
CREATE INDEX "change_logs_accountId_createdAt_idx" ON "change_logs" ("accountId", "createdAt");

CREATE TABLE "routine_activities" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "petId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deletedAt" DATETIME,
  CONSTRAINT "routine_activities_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "routine_activities_petId_fkey" FOREIGN KEY ("petId") REFERENCES "pets" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "routine_activities_accountId_id_idx" ON "routine_activities" ("accountId", "id");
CREATE INDEX "routine_activities_petId_idx" ON "routine_activities" ("petId");

CREATE TABLE "routine_completions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "activityId" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "completedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deletedAt" DATETIME,
  CONSTRAINT "routine_completions_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "routine_completions_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "routine_activities" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "routine_completions_accountId_activityId_date_key" ON "routine_completions" ("accountId", "activityId", "date");
CREATE INDEX "routine_completions_accountId_date_idx" ON "routine_completions" ("accountId", "date");
