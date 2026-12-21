-- AlterTable
ALTER TABLE "User" ADD COLUMN     "feedbackSnoozeUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "PlatformFeedback" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "rating" INTEGER NOT NULL,
    "liked" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "pain" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlatformFeedback_createdAt_idx" ON "PlatformFeedback"("createdAt");

-- CreateIndex
CREATE INDEX "PlatformFeedback_userId_createdAt_idx" ON "PlatformFeedback"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "PlatformFeedback" ADD CONSTRAINT "PlatformFeedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

