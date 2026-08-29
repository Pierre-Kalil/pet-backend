-- Existing opaque sessions cannot be converted into an access/refresh pair safely.
-- Recreating the table intentionally requires local clients to authenticate again.
PRAGMA foreign_keys=OFF;

CREATE TABLE "new_sessions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "accessTokenHash" TEXT NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "accessTokenExpiresAt" DATETIME NOT NULL,
    "refreshTokenExpiresAt" DATETIME NOT NULL,
    "revokedAt" DATETIME,
    "rotatedFromId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sessions_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "sessions_rotatedFromId_fkey" FOREIGN KEY ("rotatedFromId") REFERENCES "new_sessions" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

DROP TABLE "sessions";
ALTER TABLE "new_sessions" RENAME TO "sessions";

CREATE UNIQUE INDEX "sessions_accessTokenHash_key" ON "sessions"("accessTokenHash");
CREATE UNIQUE INDEX "sessions_refreshTokenHash_key" ON "sessions"("refreshTokenHash");
CREATE UNIQUE INDEX "sessions_rotatedFromId_key" ON "sessions"("rotatedFromId");
CREATE INDEX "sessions_accountId_refreshTokenExpiresAt_idx" ON "sessions"("accountId", "refreshTokenExpiresAt");

PRAGMA foreign_keys=ON;
