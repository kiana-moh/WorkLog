-- CreateTable
CREATE TABLE "CachedIssue" (
    "id" TEXT NOT NULL,
    "repo" TEXT NOT NULL,
    "issueNumber" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "isOpen" BOOLEAN NOT NULL DEFAULT true,
    "githubUpdatedAt" TIMESTAMPTZ(6) NOT NULL,
    "syncedAt" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CachedIssue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CachedIssue_isOpen_repo_idx" ON "CachedIssue"("isOpen", "repo");

-- CreateIndex
CREATE INDEX "CachedIssue_isOpen_syncedAt_idx" ON "CachedIssue"("isOpen", "syncedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CachedIssue_repo_issueNumber_key" ON "CachedIssue"("repo", "issueNumber");
