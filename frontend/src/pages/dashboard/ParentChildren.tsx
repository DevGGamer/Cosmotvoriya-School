import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import EmptyState from "@/components/dashboard/EmptyState";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import { fetchMyChildren, type ChildSummary } from "@/api/parent";
import { Users, Loader2, BookOpen, Coins, Star, ChevronRight } from "lucide-react";

const initials = (n: string, s: string) => `${n[0] ?? ""}${s[0] ?? ""}`.toUpperCase() || "?";

const ParentChildren = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [children, setChildren] = useState<ChildSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchMyChildren()
      .then(setChildren)
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <DashboardLayout title="Мои дети">
      <div className="max-w-3xl mx-auto space-y-5">
        <p className="text-sm text-muted-foreground">Прогресс и занятия ваших детей.</p>
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : children.length === 0 ? (
          <EmptyState icon={Users} title="Дети не привязаны" description="Обратитесь к менеджеру, чтобы связать ваш аккаунт с учеником." />
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            {children.map((c, i) => (
              <motion.button
                key={c.id}
                type="button"
                onClick={() => navigate(`/dashboard/children/${c.id}`)}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.05, 0.3) }}
                className="text-left"
              >
                <Card variant="glow" className="h-full hover:border-primary/50">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-full bg-hero-gradient flex items-center justify-center font-display font-bold text-white shrink-0">
                        {initials(c.name, c.surname)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-display font-bold text-foreground truncate">
                          {c.name} {c.surname}
                        </h3>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1"><Star className="w-3.5 h-3.5 text-primary" /> ур. {c.level}</span>
                          <span className="inline-flex items-center gap-1"><Coins className="w-3.5 h-3.5 text-amber-400" /> {c.coins}</span>
                          <span className="inline-flex items-center gap-1"><BookOpen className="w-3.5 h-3.5" /> {c.courses} курс.</span>
                        </div>
                      </div>
                      <ChevronRight className="w-5 h-5 text-muted-foreground shrink-0" />
                    </div>
                    <div className="mt-3">
                      <div className="flex justify-between text-xs text-muted-foreground mb-1">
                        <span>Прогресс</span>
                        <span>{c.progress}%</span>
                      </div>
                      <Progress value={c.progress} className="h-2" />
                    </div>
                  </CardContent>
                </Card>
              </motion.button>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default ParentChildren;
