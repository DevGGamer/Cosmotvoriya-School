-- An assignment can carry several material files (archive with pictures, unitypackage,
-- starter code…) instead of one. The existing single attachment moves into the new table.
CREATE TABLE "AssignmentFile" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssignmentFile_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AssignmentFile_assignmentId_idx" ON "AssignmentFile"("assignmentId");

ALTER TABLE "AssignmentFile" ADD CONSTRAINT "AssignmentFile_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "AssignmentFile" ("id", "assignmentId", "objectKey", "fileName", "sizeBytes", "createdAt")
SELECT 'af' || md5(random()::text || a."id"), a."id", a."attachmentKey", COALESCE(a."attachmentName", 'Материалы задания'), 0, a."updatedAt"
FROM "Assignment" a
WHERE a."attachmentKey" IS NOT NULL;

ALTER TABLE "Assignment" DROP COLUMN "attachmentKey",
DROP COLUMN "attachmentName";
