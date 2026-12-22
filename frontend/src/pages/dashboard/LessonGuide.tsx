import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, BookOpenText, ClipboardList, Film, GraduationCap, Loader2, Map as MapIcon } from "lucide-react";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import AssignmentMaterials from "@/components/dashboard/AssignmentMaterials";
import EmptyState from "@/components/dashboard/EmptyState";
import GuideMarkdown from "@/components/dashboard/GuideMarkdown";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getApiErrorMessage } from "@/api";
import { getLessonGuide, type LessonGuide as Guide } from "@/api/courses";
import { splitGuideFiles } from "@/lib/guideFiles";

/** What the student sees at each step, so the teacher does not have to guess. */
const StudentSees = ({ icon: Icon, title, text }: { icon: typeof Film; title: string; text: string | null }) => (
  <div className="flex gap-3">
    <Icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
    <div className="min-w-0">
      <p className="font-semibold text-foreground">{title}</p>
      <p className="whitespace-pre-line break-words text-base text-muted-foreground">{text || "Пока не заполнено."}</p>
    </div>
  </div>
);

/** A lesson as its teacher sees it: the guide plus the texts the student gets. */
const LessonGuide = () => {
  const { courseId, lessonId } = useParams();
  const [data, setData] = useState<Guide | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    getLessonGuide(lessonId!)
      .then((g) => live && setData(g))
      .catch((e) => live && setError(getApiErrorMessage(e)));
    return () => {
      live = false;
    };
  }, [lessonId]);

  const mapUrl = `/dashboard/courses/${courseId}`;
  const guideUrl = (id: string) => `${mapUrl}/lesson/${id}/guide`;

  if (error || !data) {
    return (
      <DashboardLayout showBack title="Методичка">
        {error ? (
          <EmptyState icon={BookOpenText} title="Методичка недоступна" description={error} />
        ) : (
          <div className="flex justify-center py-16">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        )}
      </DashboardLayout>
    );
  }

  const hw = data.homework;
  const { attached } = splitGuideFiles(data.content, data.files);
  return (
    <DashboardLayout showBack title="Методичка">
      <div className="mx-auto max-w-4xl space-y-5">
        <header className="space-y-2">
          <p className="text-sm text-muted-foreground">
            {data.courseTitle} · Регион {data.moduleIndex} · {data.moduleTitle} · локация {data.index} из {data.total}
          </p>
          <h2 className="break-words font-heading text-2xl font-bold leading-tight text-foreground">{data.title}</h2>
        </header>

        <Card variant="glass">
          <CardContent className="space-y-4 p-5 sm:p-6">
            <h3 className="font-heading text-lg font-bold text-foreground">Что видит ученик</h3>
            <StudentSees icon={Film} title="Сюжет" text={data.storyNote} />
            <StudentSees icon={GraduationCap} title="Обучение" text={data.teachingNote} />
            <StudentSees
              icon={ClipboardList}
              title={hw ? `Задание: ${hw.title}` : "Задание"}
              text={
                hw
                  ? [hw.checkType === "AUTO" ? "Тест с автопроверкой." : `Проверяете вы, максимум ${hw.maxGrade} баллов.`, hw.description]
                      .filter(Boolean)
                      .join("\n")
                  : "К этому уроку задания нет."
              }
            />
          </CardContent>
        </Card>

        <AssignmentMaterials files={attached} title="Файлы к уроку" />

        {data.content ? (
          <Card variant="glass">
            <CardContent className="p-5 sm:p-8">
              <GuideMarkdown content={data.content} files={data.files} />
            </CardContent>
          </Card>
        ) : (
          !data.files.length && <EmptyState icon={BookOpenText} title="Методички пока нет" />
        )}

        <nav className="flex flex-col gap-3 sm:flex-row sm:justify-end" aria-label="Уроки курса">
          <Button variant="glass" asChild>
            <Link to={mapUrl}>
              <MapIcon className="mr-2 h-4 w-4" /> Карта курса
            </Link>
          </Button>
          {data.prev && (
            <Button variant="glass" asChild>
              <Link to={guideUrl(data.prev.id)}>
                <ArrowLeft className="mr-2 h-4 w-4" /> Предыдущий урок
              </Link>
            </Button>
          )}
          {data.next && (
            <Button variant="glass" asChild>
              <Link to={guideUrl(data.next.id)}>
                Следующий урок <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          )}
        </nav>
      </div>
    </DashboardLayout>
  );
};

export default LessonGuide;
