-- CreateEnum
CREATE TYPE "RescheduleStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "BookingKind" ADD VALUE 'ONCE';

-- AlterTable
ALTER TABLE "ClassBooking" ADD COLUMN     "movedFromId" TEXT,
ADD COLUMN     "skipDates" DATE[] DEFAULT ARRAY[]::DATE[];

-- CreateTable
CREATE TABLE "RescheduleRequest" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,
    "toStartMin" INTEGER NOT NULL,
    "note" TEXT,
    "status" "RescheduleStatus" NOT NULL DEFAULT 'PENDING',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RescheduleRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RescheduleRequest_teacherId_status_idx" ON "RescheduleRequest"("teacherId", "status");

-- CreateIndex
CREATE INDEX "RescheduleRequest_studentId_idx" ON "RescheduleRequest"("studentId");

-- AddForeignKey
ALTER TABLE "RescheduleRequest" ADD CONSTRAINT "RescheduleRequest_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "ClassBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

