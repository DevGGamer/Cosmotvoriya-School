-- AlterEnum
ALTER TYPE "CourseStatus" ADD VALUE 'REVIEW';

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "reviewNote" TEXT,
ADD COLUMN     "submittedAt" TIMESTAMP(3);
