import ReviewFileList from "@/components/dashboard/ReviewFileList";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Award, Loader2, ThumbsUp, Lightbulb, AlertTriangle } from "lucide-react";
import { getAssignment } from "@/api/courses";

const COMMENT_STYLE: Record<string, { icon: typeof ThumbsUp; cls: string }> = {
  positive: { icon: ThumbsUp, cls: "text-green-400" },
  suggestion: { icon: Lightbulb, cls: "text-yellow-400" },
  issue: { icon: AlertTriangle, cls: "text-red-400" },
};

const AssignmentFeedback = () => {
  const { assignmentId } = useParams();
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
      <DashboardLayout showBack title="Результат">
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    );
  }

  const feedback = data?.submission?.feedback;
  const maxGrade = data?.assignment?.maxGrade ?? 100;

  if (!feedback) {
    return (
      <DashboardLayout showBack title="Результат">
        <p className="text-center text-muted-foreground py-16">Работа ещё не проверена.</p>
      </DashboardLayout>
    );
  }

  const comments: { type: string; text: string }[] = feedback.comments ?? [];

  return (
    <DashboardLayout showBack title={data.assignment.title}>
      <div className="max-w-2xl mx-auto space-y-6">
        <Card variant="glow">
          <CardContent className="p-8 text-center">
            <motion.div
              initial={{ scale: 0, rotate: -20 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 200, damping: 12 }}
              className="w-24 h-24 mx-auto mb-4 rounded-full bg-gradient-to-br from-primary to-secondary flex items-center justify-center shadow-[0_0_50px_hsl(259_100%_59%/0.5)]"
            >
              <Award className="w-12 h-12 text-primary-foreground" />
            </motion.div>
            <div className="text-4xl font-display font-bold gradient-text mb-1">
              {feedback.grade}/{maxGrade}
            </div>
            <p className="text-muted-foreground">Оценка за задание</p>
          </CardContent>
        </Card>

        {comments.length > 0 && (
          <Card variant="glass">
            <CardHeader>
              <CardTitle className="font-display">Комментарии преподавателя</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {comments.map((c, i) => {
                const style = COMMENT_STYLE[c.type] ?? COMMENT_STYLE.suggestion;
                const Icon = style.icon;
                return (
                  <div key={i} className="flex items-start gap-3 p-3 rounded-lg bg-card/50">
                    <Icon className={`w-5 h-5 mt-0.5 shrink-0 ${style.cls}`} />
                    <p className="text-foreground/90 whitespace-pre-wrap">{c.text}</p>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        )}
        {(data.submission.reviewFiles ?? []).length > 0 && (
          <Card variant="glass">
            <CardContent className="p-5">
              <ReviewFileList files={data.submission.reviewFiles} title="Файлы от преподавателя" />
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
};

export default AssignmentFeedback;
