-- CreateTable
CREATE TABLE "LevelUp" (
    "id" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "reachedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,

    CONSTRAINT "LevelUp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LevelUp_userId_level_key" ON "LevelUp"("userId", "level");

-- AddForeignKey
ALTER TABLE "LevelUp" ADD CONSTRAINT "LevelUp_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
