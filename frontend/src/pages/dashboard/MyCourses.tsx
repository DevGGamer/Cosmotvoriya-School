import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import EmptyState from "@/components/dashboard/EmptyState";
import VoxelPlanet from "@/components/space/VoxelPlanet";
import { BookOpen, Play, Loader2, Map as MapIcon, MapPin, Sparkles, Trophy, User } from "lucide-react";
import { myCourses } from "@/api/courses";

interface MyCourse {
  id: string;
  slug?: string | null;
  title: string;
  description?: string | null;
  level?: string;
  colorFrom?: string | null;
  colorTo?: string | null;
  planetType?: string | null;
  progress: number;
  totalLessons: number;
  completedLessons: number;
  access?: "TRIAL" | "FULL";
  instructor?: string | null;
  next?: { id: string; title: string; moduleTitle: string; index: number } | null;
}

const glow = (hex?: string | null) => (hex && /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#9a6cf6");

/** One course = one planet: the planet itself, how much is explored and the next location to go to. */
const CoursePlanetCard = ({ c, i }: { c: MyCourse; i: number }) => {
  const trial = c.access === "TRIAL";
  const done = !trial && c.totalLessons > 0 && c.completedLessons >= c.totalLessons;
  const mapUrl = `/dashboard/courses/${c.id}`;
  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(i * 0.07, 0.4) }}
      className="glass-card rounded-3xl overflow-hidden grid md:grid-cols-[minmax(220px,280px)_1fr]"
    >
      {/* The planet, lit by its own colours */}
      <Link
        to={mapUrl}
        aria-label={`Карта планеты «${c.title}»`}
        className="relative flex items-center justify-center py-8 md:py-0 min-h-[200px]"
        style={{
          background: `radial-gradient(circle at 50% 50%, ${glow(c.colorFrom)}38 0%, ${glow(c.colorTo)}14 45%, transparent 72%)`,
        }}
      >
        <VoxelPlanet
          seed={c.slug ?? c.id}
          from={c.colorFrom}
          to={c.colorTo}
          type={c.planetType}
          className="w-40 h-40 md:w-48 md:h-48"
          title={`Планета «${c.title}»`}
        />
      </Link>

      <div className="p-5 md:p-7 flex flex-col gap-4 min-w-0">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            {trial ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 text-amber-300 px-3 py-0.5 text-xs font-medium">
                <Sparkles className="w-3.5 h-3.5" /> Пробное занятие
              </span>
            ) : done ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-green-500/15 text-green-400 px-3 py-0.5 text-xs font-medium">
                <Trophy className="w-3.5 h-3.5" /> Планета исследована
              </span>
            ) : (
              <span className="text-sm font-medium text-primary">Планета</span>
            )}
            {c.level && <span className="text-sm text-muted-foreground">· {c.level}</span>}
          </div>
          <h2 className="font-heading text-2xl font-bold text-foreground leading-tight break-words">{c.title}</h2>
          {c.description && <p className="text-muted-foreground mt-2 line-clamp-2">{c.description}</p>}
        </div>

        {!trial && (
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 mb-2">
              <span className="font-bold text-foreground">Исследовано {c.progress}%</span>
              <span className="text-sm text-muted-foreground">
                локаций {c.completedLessons} из {c.totalLessons}
              </span>
            </div>
            <Progress value={c.progress} className="h-2.5" />
          </div>
        )}

        {/* What to do now */}
        {c.next && (
          <div className="rounded-2xl border border-primary/30 bg-primary/10 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-sm font-medium text-primary">
                <MapPin className="w-4 h-4" /> Следующая локация · {c.next.moduleTitle}
              </p>
              <p className="font-bold text-foreground truncate">{c.next.title}</p>
            </div>
            <Button variant="cosmic" asChild className="shrink-0">
              <Link to={`${mapUrl}/lesson/${c.next.id}`}>
                <Play className="w-4 h-4 mr-2" />
                {c.completedLessons === 0 ? "Начать" : "Продолжить"}
              </Link>
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 mt-auto">
          {c.instructor ? (
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <User className="w-4 h-4" /> Преподаватель: {c.instructor}
            </span>
          ) : (
            <span />
          )}
          <Button variant={c.next ? "ghost" : "cosmic"} asChild>
            <Link to={mapUrl}>
              <MapIcon className="w-4 h-4 mr-2" />
              {trial ? "О пробном занятии" : "Карта планеты"}
            </Link>
          </Button>
        </div>
      </div>
    </motion.article>
  );
};

const MyCourses = () => {
  const [courses, setCourses] = useState<MyCourse[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    myCourses()
      .then(setCourses)
      .catch(() => setCourses([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout title="Мои курсы">
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="У вас пока нет курсов"
          description="Запишитесь на курс через менеджера, чтобы начать космическое обучение."
        />
      ) : (
        <div className="max-w-5xl mx-auto space-y-5">
          {courses.map((c, i) => (
            <CoursePlanetCard key={c.id} c={c} i={i} />
          ))}
        </div>
      )}
    </DashboardLayout>
  );
};

export default MyCourses;
