import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import StarField from "@/components/StarField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fetchPublicCourse, type PublicCourseDetail } from "@/api/cms";
import VoxelPlanet from "@/components/space/VoxelPlanet";
import {
  ArrowLeft,
  Clock,
  CheckCircle2,
  Target,
  Code2,
  Award,
  User,
  Loader2,
} from "lucide-react";

const FROM = "#7c3aed";
const TO = "#4f46e5";
const hex = (v: string | null, fallback: string) => (v && /^#/.test(v) ? v : fallback);

interface CourseView {
  title: string;
  description: string;
  age: string;
  level: string;
  durationText?: string | null;
  icon: string;
  from: string;
  to: string;
  planetType?: string | null;
  skills: string[];
  importance?: string;
  modules?: { title: string; lessons: number; outcomes: string[] }[];
  skillsGained?: { category: string; items: string[] }[];
  projectsShowcase?: { title: string; description: string }[];
  instructorsShowcase?: { name: string; role: string; experience?: string }[];
}

const fromApi = (c: PublicCourseDetail): CourseView => ({
  title: c.title,
  description: c.description,
  age: c.ageRange ?? "",
  level: c.difficulty ?? "",
  durationText: c.durationText,
  icon: c.icon || "🚀",
  from: hex(c.colorFrom, FROM),
  to: hex(c.colorTo, TO),
  planetType: c.planetType,
  skills: c.skills ?? [],
  modules: (c.modules ?? []).map((m) => ({ title: m.title, lessons: m.lessonCount, outcomes: m.skills ?? [] })),
  importance: c.importance ?? undefined,
  skillsGained: c.skillsGained ?? [],
  projectsShowcase: c.projectsShowcase ?? [],
  instructorsShowcase: c.instructorsShowcase ?? [],
});

const SectionTitle = ({ children }: { children: React.ReactNode }) => (
  <h2 className="text-3xl font-display font-bold mb-8 text-center">
    <span className="text-foreground">{children}</span>
  </h2>
);

const CourseDetail = () => {
  const { courseSlug } = useParams();
  const { data, isLoading } = useQuery({
    queryKey: ["public-course", courseSlug],
    queryFn: () => fetchPublicCourse(courseSlug!),
    enabled: !!courseSlug,
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const view: CourseView | null = data ? fromApi(data) : null;

  if (!view) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Card variant="glass" className="p-8 text-center">
          <h1 className="text-2xl font-bold mb-4">Курс не найден</h1>
          <Link to="/#programs">
            <Button>Вернуться к курсам</Button>
          </Link>
        </Card>
      </div>
    );
  }


  return (
    <div className="min-h-screen bg-background">
      <Header />
      <StarField />

      <main className="relative z-10 pt-24 pb-16">
        {/* Hero */}
        <section className="py-12 relative overflow-hidden">
                    <div className="container mx-auto px-4 relative">
            <Link to="/#programs" className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors mb-6">
              <ArrowLeft className="w-4 h-4" />
              Назад к курсам
            </Link>

            <div className="flex flex-col lg:flex-row gap-8 items-start">
              <div className="flex-1">
                <div className="flex items-center gap-4 mb-4">
                  <VoxelPlanet seed={courseSlug ?? view.title} from={view.from} to={view.to} type={view.planetType} size={80} className="shrink-0" title="Планета курса" />
                  <div>
                    {view.level && <Badge variant="secondary">{view.level}</Badge>}
                    {view.age && <span className="ml-2 text-sm text-accent font-medium">{view.age}</span>}
                  </div>
                </div>

                <h1 className="font-heading text-[32px] md:text-5xl font-bold leading-tight mb-4">{view.title}</h1>

                <p className="text-lg text-muted-foreground mb-6">{view.description}</p>

                <div className="flex flex-wrap gap-4 mb-6">
                  {view.durationText && (
                    <div className="flex items-center gap-2">
                      <Clock className="w-5 h-5 text-primary" />
                      <span className="text-foreground">{view.durationText}</span>
                    </div>
                  )}
                </div>

                {view.skills.length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-8">
                    {view.skills.map((skill) => (
                      <span key={skill} className="px-4 py-2 rounded-full bg-primary/10 text-primary font-medium text-sm">
                        {skill}
                      </span>
                    ))}
                  </div>
                )}

                <Link to="/#enrollment">
                  <Button size="lg" variant="cosmic" className="text-lg px-8">
                    Записаться на бесплатный урок
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Importance */}
        {view.importance && (
          <section className="py-12">
            <div className="container mx-auto px-4">
              <Card variant="glow" className="overflow-hidden">
                <CardContent className="p-8">
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-xl bg-primary/15 text-primary flex items-center justify-center flex-shrink-0">
                      <Target className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="text-2xl font-display font-bold mb-4">Почему этот курс важен?</h2>
                      <p className="text-lg text-muted-foreground leading-relaxed">{view.importance}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </section>
        )}

        {/* Modules */}
        {view.modules && view.modules.length > 0 && (
          <section className="py-12">
            <div className="container mx-auto px-4">
              <SectionTitle>Программа курса</SectionTitle>
              <div className="grid md:grid-cols-2 gap-6">
                {view.modules.map((module, index) => (
                  <Card key={index} variant="glass" className="hover:-translate-y-1 transition-transform">
                    <CardHeader>
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold">
                          {index + 1}
                        </div>
                        <div>
                          <CardTitle className="text-lg">{module.title}</CardTitle>
                          <p className="text-sm text-muted-foreground">{module.lessons} уроков</p>
                        </div>
                      </div>
                    </CardHeader>
                    {module.outcomes.length > 0 && (
                      <CardContent>
                        <h4 className="text-sm font-medium text-foreground mb-2">Чему научится:</h4>
                        <ul className="space-y-2">
                          {module.outcomes.map((outcome, i) => (
                            <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                              <CheckCircle2 className="w-4 h-4 text-green-500 mt-0.5 flex-shrink-0" />
                              {outcome}
                            </li>
                          ))}
                        </ul>
                      </CardContent>
                    )}
                  </Card>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Skills gained */}
        {view.skillsGained && view.skillsGained.length > 0 && (
          <section className="py-12 bg-muted/10">
            <div className="container mx-auto px-4">
              <SectionTitle>Навыки после курса</SectionTitle>
              <div className="grid md:grid-cols-2 gap-6">
                {view.skillsGained.map((category, index) => (
                  <Card key={index} variant="cosmic">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <Award className="w-5 h-5 text-primary" />
                        {category.category}
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="flex flex-wrap gap-2">
                        {category.items.map((skill, i) => (
                          <Badge key={i} variant="secondary" className="text-sm py-1.5 px-3">
                            {skill}
                          </Badge>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Projects */}
        {view.projectsShowcase && view.projectsShowcase.length > 0 && (
          <section className="py-12">
            <div className="container mx-auto px-4">
              <SectionTitle>Проекты курса</SectionTitle>
              <div className="grid md:grid-cols-3 gap-6">
                {view.projectsShowcase.map((project, index) => (
                  <Card key={index} variant="glass" className="overflow-hidden group hover:-translate-y-2 transition-all duration-300">
                    <div className="aspect-video bg-primary/10 flex items-center justify-center">
                      <Code2 className="w-12 h-12 text-primary/60 group-hover:scale-110 transition-transform" />
                    </div>
                    <CardContent className="p-4">
                      <h3 className="font-bold text-foreground mb-1">{project.title}</h3>
                      <p className="text-sm text-muted-foreground">{project.description}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Instructors */}
        {view.instructorsShowcase && view.instructorsShowcase.length > 0 && (
          <section className="py-12 bg-muted/10">
            <div className="container mx-auto px-4">
              <SectionTitle>Преподаватели</SectionTitle>
              <div className="grid md:grid-cols-2 gap-6 max-w-3xl mx-auto">
                {view.instructorsShowcase.map((instructor, index) => (
                  <Card key={index} variant="glass">
                    <CardContent className="p-6 flex items-center gap-4">
                      <div className="w-16 h-16 rounded-full bg-primary/15 text-primary flex items-center justify-center">
                        <User className="w-8 h-8" />
                      </div>
                      <div>
                        <h3 className="font-bold text-lg text-foreground">{instructor.name}</h3>
                        <p className="text-primary font-medium">{instructor.role}</p>
                        {instructor.experience && <p className="text-sm text-muted-foreground">{instructor.experience}</p>}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* CTA */}
        <section className="py-16">
          <div className="container mx-auto px-4 text-center">
            <Card variant="glow" className="p-8 md:p-12">
              <h2 className="font-heading text-2xl md:text-3xl font-bold mb-4">Готовы начать?</h2>
              <p className="text-lg text-muted-foreground mb-8 max-w-2xl mx-auto">
                Первый урок бесплатный: преподаватель познакомится с ребёнком, определит уровень и вместе с ним соберёт первую мини-игру.
              </p>
              <Link to="/#enrollment">
                <Button size="lg" variant="cosmic" className="text-lg px-10">
                  Записаться на бесплатный урок
                </Button>
              </Link>
            </Card>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
};

export default CourseDetail;
