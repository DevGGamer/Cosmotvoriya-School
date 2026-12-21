-- AlterEnum
ALTER TYPE "LeadStatus" ADD VALUE 'ACCOUNT_CREATED';

-- AlterTable
ALTER TABLE "LessonPackage" ADD COLUMN     "lowNotifiedAt" TIMESTAMP(3);
