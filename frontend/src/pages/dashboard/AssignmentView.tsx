import { useEffect, useState } from "react";
import ReviewFileList from "@/components/dashboard/ReviewFileList";
import AssignmentMaterials from "@/components/dashboard/AssignmentMaterials";
import { useParams, useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { FileText, Loader2, CheckCircle2, Clock, Send } from "lucide-react";
import { getAssignment } from "@/api/courses";

const STATUS_LABEL: Record<string, string> = {
  SUBMITTED: "На проверке",
  IN_REVIEW: "На проверке",
  REVIEWED: "Проверено",
  RETURNED: "На доработке",
};

const AssignmentView = () => {
  const { courseId, assignmentId } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getAssignment(assignmentId!)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [assignmentId]);

  if (loading) {
    return (
      <DashboardLayout showBack title="Задание">
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    );
  }
  if (!data?.assignment) {
    return (
      <DashboardLayout showBack title="Задание">
        <p className="text-center text-muted-foreground py-16">Задание не найдено.</p>
      </DashboardLayout>
    );
  }

  const { assignment, submission } = data;
  const base = `/dashboard/courses/${courseId}/assignment/${assignmentId}`;

  return (
    <DashboardLayout showBack title={assignment.title}>
      <div className="max-w-3xl mx-auto space-y-6">
        <AssignmentMaterials files={assignment.files ?? []} />
        <Card variant="glow">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display">
              <FileText className="w-5 h-5 text-primary" />
              Условие задания
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-foreground/90 whitespace-pre-wrap leading-relaxed">
              {assignment.description || "Описание задания появится позже."}
            </p>
            <p className="text-sm text-muted-foreground mt-4">Максимальный балл: {assignment.maxGrade}</p>
          </CardContent>
        </Card>

        <Card variant="glass">
          <CardContent className="p-6">
            {submission ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  {submission.status === "REVIEWED" ? (
                    <CheckCircle2 className="w-5 h-5 text-green-500" />
                  ) : (
                    <Clock className="w-5 h-5 text-yellow-400" />
                  )}
                  <Badge>{STATUS_LABEL[submission.status]}</Badge>
                  {submission.feedback && (
                    <span className="font-bold text-primary ml-auto">
                      {submission.feedback.grade}/{assignment.maxGrade}
                    </span>
                  )}
                </div>
                {submission.status === "RETURNED" && submission.returnNote && (
                  <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-4">
                    <p className="font-bold text-foreground">Что доработать</p>
                    <p className="text-base text-foreground/90 mt-1 whitespace-pre-wrap">{submission.returnNote}</p>
                    <div className="mt-2">
                      <ReviewFileList files={submission.reviewFiles ?? []} />
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-3">
                  <Button
                    variant={submission.status === "RETURNED" ? "cosmic" : "outline"}
                    onClick={() => navigate(`${base}/submit`)}
                  >
                    {submission.status === "RETURNED" ? "Сдать заново" : "Изменить сдачу"}
                  </Button>
                  {submission.status === "REVIEWED" && (
                    <Button variant="cosmic" onClick={() => navigate(`${base}/feedback`)}>
                      Посмотреть результат
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <Button variant="cosmic" size="lg" className="w-full" onClick={() => navigate(`${base}/submit`)}>
                <Send className="w-5 h-5 mr-2" />
                Сдать задание
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default AssignmentView;
