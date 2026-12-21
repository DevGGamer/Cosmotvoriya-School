-- AlterEnum
ALTER TYPE "SubmissionStatus" ADD VALUE 'RETURNED';

-- AlterTable
ALTER TABLE "Submission" ADD COLUMN     "returnNote" TEXT,
ADD COLUMN     "returnedAt" TIMESTAMP(3);
