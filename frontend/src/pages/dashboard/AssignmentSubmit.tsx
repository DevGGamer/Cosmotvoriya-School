import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { useToast } from "@/hooks/use-toast";
import { Send, Loader2, Code } from "lucide-react";
import { getAssignment, submitAssignment } from "@/api/courses";
import { getApiErrorMessage } from "@/api";

const AssignmentSubmit = () => {
  const { courseId, assignmentId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [title, setTitle] = useState("");
  const [code, setCode] = useState("");
  const [comment, setComment] = useState("");

  useEffect(() => {
    getAssignment(assignmentId!)
      .then((d) => {
        setTitle(d.assignment?.title ?? "");
        if (d.submission) {
          setCode(d.submission.codeContent ?? "");
          setComment(d.submission.comment ?? "");
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [assignmentId]);

  const submit = async () => {
    setSubmitting(true);
    try {
      await submitAssignment(assignmentId!, { codeContent: code, comment });
      toast({ title: "Задание отправлено! 🚀", description: "Преподаватель проверит вашу работу." });
      navigate(`/dashboard/courses/${courseId}/assignment/${assignmentId}`);
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout showBack title="Сдать задание">
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout showBack title={title || "Сдать задание"}>
      <div className="max-w-3xl mx-auto space-y-6">
        <Card variant="glass">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display">
              <Code className="w-5 h-5 text-secondary" />
              Ваш код / решение
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Textarea
              rows={12}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Вставьте код решения…"
              className="font-mono text-sm"
            />
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">Комментарий (необязательно)</label>
              <Textarea
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Что получилось, что вызвало сложности…"
              />
            </div>
            <Button variant="cosmic" size="lg" className="w-full" onClick={submit} disabled={submitting}>
              <Send className="w-5 h-5 mr-2" />
              {submitting ? "Отправляем…" : "Отправить на проверку"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default AssignmentSubmit;
