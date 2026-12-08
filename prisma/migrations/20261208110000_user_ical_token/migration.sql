-- AlterTable
ALTER TABLE "User" ADD COLUMN "icalToken" TEXT,
ADD COLUMN "icalTokenCreatedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "User_icalToken_key" ON "User"("icalToken");
