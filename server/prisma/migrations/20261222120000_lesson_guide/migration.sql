-- Teacher's guide of a lesson (Markdown). A table of its own, so the solutions in it can't
-- slip into a response that returns the lesson to a student.
CREATE TABLE "LessonGuide" (
    "lessonId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LessonGuide_pkey" PRIMARY KEY ("lessonId")
);

ALTER TABLE "LessonGuide" ADD CONSTRAINT "LessonGuide_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;
