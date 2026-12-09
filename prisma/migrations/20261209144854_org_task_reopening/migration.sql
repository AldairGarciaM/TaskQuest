-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'ORG_TASK_REOPENED';

-- CreateTable
CREATE TABLE "OrgTaskReopening" (
    "id" TEXT NOT NULL,
    "taskTitle" TEXT NOT NULL,
    "difficulty" "Difficulty" NOT NULL,
    "xp" INTEGER NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL,
    "reopenedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "reopenedById" TEXT,
    "organizationId" TEXT NOT NULL,

    CONSTRAINT "OrgTaskReopening_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrgTaskReopening_userId_reopenedAt_idx" ON "OrgTaskReopening"("userId", "reopenedAt");

-- AddForeignKey
ALTER TABLE "OrgTaskReopening" ADD CONSTRAINT "OrgTaskReopening_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgTaskReopening" ADD CONSTRAINT "OrgTaskReopening_reopenedById_fkey" FOREIGN KEY ("reopenedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgTaskReopening" ADD CONSTRAINT "OrgTaskReopening_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
