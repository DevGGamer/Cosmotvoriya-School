import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import EmptyState from "@/components/dashboard/EmptyState";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import { fetchTeacherStudents, type TeacherStudent } from "@/api/teacher";
import { Contact, Loader2 } from "lucide-react";

const initials = (n: string, s: string) => `${n[0] ?? ""}${s[0] ?? ""}`.toUpperCase() || "?";

const TeacherStudents = () => {
  const { toast } = useToast();
  const [students, setStudents] = useState<TeacherStudent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchTeacherStudents()
      .then(setStudents)
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <DashboardLayout title="Мои ученики">
      <div className="max-w-3xl mx-auto space-y-5">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : students.length === 0 ? (
          <EmptyState icon={Contact} title="Учеников пока нет" description="Сюда попадут ученики, записанные на ваши курсы." />
        ) : (
          <div className="space-y-4">
            {students.map((s, i) => (
              <motion.div key={s.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.04, 0.3) }}>
                <Card variant="glow">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-11 h-11 rounded-full bg-hero-gradient flex items-center justify-center font-display font-bold text-white shrink-0">
                        {initials(s.name, s.surname)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-display font-bold text-foreground truncate">
                          {s.name} {s.surname}
                        </h3>
                        <span className="text-xs text-muted-foreground">Общий прогресс: {s.overall}%</span>
                      </div>
                    </div>
                    <div className="space-y-2">
                      {s.courses.map((c) => (
                        <Link
                          key={c.courseId}
                          to={`/dashboard/courses/${c.courseId}`}
                          title="Карта курса и методички"
                          className="block rounded-lg border border-border/50 bg-card/40 p-2.5 transition-colors hover:border-primary/50"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-foreground truncate flex items-center gap-2 min-w-0">
                              <span className="truncate">{c.icon ? `${c.icon} ` : ""}{c.title}</span>
                              {c.access === "TRIAL" && (
                                <span className="text-xs px-1.5 py-0.5 rounded-full bg-amber-400/15 text-amber-300 shrink-0">пробный</span>
                              )}
                            </span>
                            <span className="text-xs text-muted-foreground shrink-0">
                              {c.completedLessons}/{c.totalLessons} · {c.progress}%
                            </span>
                          </div>
                          <Progress value={c.progress} className="h-1.5 mt-2" />
                        </Link>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default TeacherStudents;
