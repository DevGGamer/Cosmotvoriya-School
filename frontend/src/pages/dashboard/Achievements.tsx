import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { getMyAchievements } from "@/api/overview";
import { Trophy, Lock, Loader2 } from "lucide-react";

const EMOJI: Record<string, string> = {
  "first-lesson": "🚀",
  "first-course": "🎓",
  "streak-7": "🔥",
  "first-project": "🛠️",
};

interface Ach {
  id: string;
  code: string;
  name: string;
  description: string | null;
  earned: boolean;
}

const Achievements = () => {
  const [data, setData] = useState<{ total: number; earned: number; achievements: Ach[] } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getMyAchievements()
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  const pct = data && data.total ? Math.round((data.earned / data.total) * 100) : 0;

  return (
    <DashboardLayout title="Достижения">
      <div className="max-w-4xl mx-auto space-y-6">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : !data ? (
          <p className="text-muted-foreground text-center py-16">Не удалось загрузить достижения.</p>
        ) : (
          <>
            <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
              <Card variant="glow">
                <CardContent className="p-6 flex items-center gap-5">
                  <div className="w-16 h-16 rounded-2xl pixel-corners bg-gradient-to-br from-yellow-400 to-amber-500 flex items-center justify-center shrink-0 shadow-[var(--shadow-glow-sm)]">
                    <Trophy className="w-8 h-8 text-white" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-baseline gap-2 mb-2">
                      <span className="font-heading font-bold tabular-nums text-base text-foreground">
                        {data.earned}/{data.total}
                      </span>
                      <span className="text-sm text-muted-foreground">получено</span>
                    </div>
                    <Progress value={pct} className="h-3" />
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {data.achievements.map((a, i) => (
                <motion.div
                  key={a.id}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: Math.min(i * 0.05, 0.4) }}
                >
                  <Card
                    variant="glass"
                    className={`text-center h-full ${a.earned ? "border-primary/40 shadow-[var(--shadow-glow-sm)]" : "opacity-70"}`}
                  >
                    <CardContent className="p-5">
                      <div
                        className={`relative w-16 h-16 mx-auto mb-3 rounded-2xl flex items-center justify-center text-3xl ${
                          a.earned ? "bg-gradient-to-br from-primary/30 to-secondary/30" : "bg-muted/40 grayscale"
                        }`}
                      >
                        {a.earned ? (
                          EMOJI[a.code] ?? "🏆"
                        ) : (
                          <Lock className="w-6 h-6 text-muted-foreground" />
                        )}
                      </div>
                      <h3 className="font-bold text-sm text-foreground">{a.name}</h3>
                      {a.description && (
                        <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{a.description}</p>
                      )}
                    </CardContent>
                  </Card>
                </motion.div>
              ))}
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default Achievements;
