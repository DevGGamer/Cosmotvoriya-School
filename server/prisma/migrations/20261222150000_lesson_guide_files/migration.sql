-- Pictures and files of a lesson guide. The text refers to them by name, so a name is unique in a lesson.
CREATE TABLE "LessonGuideFile" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "isImage" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LessonGuideFile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LessonGuideFile_lessonId_fileName_key" ON "LessonGuideFile"("lessonId", "fileName");

ALTER TABLE "LessonGuideFile" ADD CONSTRAINT "LessonGuideFile_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;
