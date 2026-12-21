import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import VoxelPlanet from "@/components/space/VoxelPlanet";
import { useToast } from "@/hooks/use-toast";
import { listCoursesAdmin, createCourse } from "@/api/courses";
import { getApiErrorMessage } from "@/api";
import { Plus, BookOpen, Users, Pencil, Loader2, MessageSquareWarning } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { COURSE_STATUS_CLASS as STATUS_CLASS, COURSE_STATUS_LABELS as STATUS_LABELS } from "@/lib/courseStatus";


const MethodologistPanel = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [courses, setCourses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const waiting = courses.filter((c) => c.status === "REVIEW");

  useEffect(() => {
    listCoursesAdmin()
      .then(setCourses)
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The course gets its name right away: no more lists of identical "Новый курс".
  const createNew = async () => {
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      const c = await createCourse({ title: newTitle.trim(), description: "" });
      navigate(`/dashboard/course-builder/${c.id}`);
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
      setCreating(false);
    }
  };

  return (
    <DashboardLayout title="Курсы">
      <div className="space-y-6">
        {isAdmin && waiting.length > 0 && (
          <Card variant="glass" className="border-sky-500/40">
            <CardContent className="p-5">
              <h2 className="font-display font-bold text-lg text-foreground mb-3">
                Ждут вашей проверки: {waiting.length}
              </h2>
              <div className="space-y-2">
                {waiting.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => navigate(`/dashboard/course-builder/${c.id}`)}
                    className="w-full flex items-center gap-3 rounded-lg border border-border/60 px-4 py-3 text-left hover:border-sky-400/60 transition-colors"
                  >
                    <VoxelPlanet seed={c.slug} from={c.colorFrom} to={c.colorTo} type={c.planetType} size={36} spin={false} />
                    <span className="flex-1 font-semibold text-foreground">{c.title}</span>
                    <span className="text-sm text-sky-300">Проверить →</span>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <p className="text-muted-foreground">
            Готовый курс отправьте на проверку — на сайте он появится после одобрения администратора.
          </p>
          <Button variant="cosmic" onClick={() => setNewOpen(true)}>
            <Plus className="w-4 h-4 mr-2" /> Создать курс
          </Button>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : courses.length === 0 ? (
          <Card variant="glass">
            <CardContent className="py-12 text-center text-muted-foreground">
              Курсов пока нет. Создайте первый!
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {courses.map((c, i) => (
              <motion.div
                key={c.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.05, 0.3) }}
              >
                <Card
                  variant="glass"
                  className="h-full cursor-pointer hover:border-primary/40 transition-colors"
                  onClick={() => navigate(`/dashboard/course-builder/${c.id}`)}
                >
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between mb-3">
                      <VoxelPlanet seed={c.slug} from={c.colorFrom} to={c.colorTo} type={c.planetType} size={56} spin={false} />
                      <Badge className={STATUS_CLASS[c.status]}>{STATUS_LABELS[c.status]}</Badge>
                    </div>
                    <h3 className="font-display font-bold text-lg text-foreground mb-1">{c.title}</h3>
                    <p className="text-sm text-muted-foreground line-clamp-2 mb-4">
                      {c.description || "Без описания"}
                    </p>
                    {c.status === "DRAFT" && c.reviewNote && (
                      <p className="flex items-start gap-2 text-sm text-amber-300 mb-4">
                        <MessageSquareWarning className="w-4 h-4 mt-0.5 shrink-0" />
                        <span className="line-clamp-2">На доработку: {c.reviewNote}</span>
                      </p>
                    )}
                    <div className="flex items-center gap-4 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <BookOpen className="w-4 h-4" /> {c.moduleCount} мод.
                      </span>
                      <span className="flex items-center gap-1">
                        <Users className="w-4 h-4" /> {c.studentCount}
                      </span>
                      <span className="ml-auto flex items-center gap-1 text-primary">
                        <Pencil className="w-4 h-4" /> Открыть
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={newOpen} onOpenChange={(o) => !creating && setNewOpen(o)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Новый курс</DialogTitle>
            <DialogDescription>Название можно поменять потом. Курс создаётся черновиком — на сайте его не видно.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              createNew();
            }}
          >
            <Input autoFocus value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Например: Python: первые игры" className="h-11" />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setNewOpen(false)} disabled={creating}>
                Отмена
              </Button>
              <Button type="submit" variant="cosmic" disabled={creating || !newTitle.trim()}>
                {creating ? "Создаём…" : "Создать и открыть"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
};

export default MethodologistPanel;
