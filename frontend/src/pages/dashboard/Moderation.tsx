import { useEffect, useState } from "react";
import { safeHref } from "@/lib/utils";
import { Check, ExternalLink, Loader2, Star, X } from "lucide-react";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import VoxelPlanet from "@/components/space/VoxelPlanet";
import { seedColors } from "@/components/space/PixelPlanet";
import {
  fetchModeration,
  moderateProject,
  moderateReview,
  type ModerationProject,
  type ModerationReview,
} from "@/api/showcase";

const Badge = ({ status }: { status: string }) =>
  status === "APPROVED" ? (
    <span className="rounded-full bg-teal-500/15 px-2 py-0.5 text-xs text-teal-300">на сайте</span>
  ) : (
    <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-xs text-amber-300">ждёт проверки</span>
  );

/**
 * What goes on the public site. Methodologist — students' projects (shown only with a parent's
 * consent), manager — parents' reviews, admin — both. «Снять» removes an item from the site.
 */
const Moderation = () => {
  const { toast } = useToast();
  const [data, setData] = useState<{ projects: ModerationProject[] | null; reviews: ModerationReview[] | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = () => fetchModeration().then(setData).catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(id);
    try {
      await fn();
      toast({ title: ok });
      await load();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const rejectProject = (p: ModerationProject) => {
    const note = p.status === "PENDING" ? window.prompt("Почему не подходит? (увидят ученик и родитель)") : "";
    if (note === null) return;
    run(p.id, () => moderateProject(p.id, "REJECTED", note || undefined), p.status === "APPROVED" ? "Снято с сайта" : "Отклонено");
  };

  return (
    <DashboardLayout title="Модерация">
      {!data ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : (
        <div className="space-y-8">
          {data.projects && (
            <section className="space-y-3">
              <div>
                <h2 className="font-display text-xl font-bold text-foreground">Проекты учеников</h2>
                <p className="text-sm text-muted-foreground">
                  Родитель дал согласие показать проект. На сайте — название, описание, ссылка и имя ребёнка без фамилии.
                </p>
              </div>
              {data.projects.length === 0 && <p className="text-muted-foreground">Пока ничего не прислали.</p>}
              <div className="grid gap-3 md:grid-cols-2">
                {data.projects.map((p) => {
                  const [from, to] = p.colorFrom && p.colorTo ? [p.colorFrom, p.colorTo] : seedColors(p.id);
                  return (
                    <Card key={p.id} variant="glass">
                      <CardContent className="flex gap-4 p-4">
                        <VoxelPlanet seed={p.id} from={from} to={to} type={p.planetType} size={56} />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground">{p.title}</span>
                            <Badge status={p.status} />
                          </div>
                          <p className="text-sm text-muted-foreground">
                            {p.student}
                            {p.age ? `, ${p.age} лет` : ""}
                          </p>
                          {p.description && <p className="text-sm text-foreground/80">{p.description}</p>}
                          {p.linkUrl && (
                            <a href={safeHref(p.linkUrl)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                              <ExternalLink className="h-3.5 w-3.5" /> {p.linkUrl}
                            </a>
                          )}
                          <div className="flex gap-2 pt-2">
                            {p.status === "PENDING" && (
                              <Button size="sm" variant="cosmic" disabled={busy === p.id} onClick={() => run(p.id, () => moderateProject(p.id, "APPROVED"), "Проект на сайте")}>
                                <Check className="mr-1 h-4 w-4" /> Опубликовать
                              </Button>
                            )}
                            <Button size="sm" variant="outline" disabled={busy === p.id} onClick={() => rejectProject(p)}>
                              <X className="mr-1 h-4 w-4" /> {p.status === "APPROVED" ? "Снять с сайта" : "Отклонить"}
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </section>
          )}

          {data.reviews && (
            <section className="space-y-3">
              <div>
                <h2 className="font-display text-xl font-bold text-foreground">Отзывы родителей</h2>
                <p className="text-sm text-muted-foreground">Публикуем как есть — текст не правим. Не подходит — отклоните.</p>
              </div>
              {data.reviews.length === 0 && <p className="text-muted-foreground">Отзывов пока нет.</p>}
              <div className="grid gap-3 md:grid-cols-2">
                {data.reviews.map((r) => (
                  <Card key={r.id} variant="glass">
                    <CardContent className="space-y-2 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-foreground">{r.authorName}</span>
                        <Badge status={r.status} />
                        {r.rating ? (
                          <span className="ml-auto inline-flex items-center gap-1 text-sm text-primary">
                            <Star className="h-4 w-4 fill-primary" /> {r.rating}
                          </span>
                        ) : null}
                      </div>
                      <p className="whitespace-pre-line text-sm text-foreground/90">«{r.text}»</p>
                      <div className="flex gap-2 pt-1">
                        {r.status === "PENDING" && (
                          <Button size="sm" variant="cosmic" disabled={busy === r.id} onClick={() => run(r.id, () => moderateReview(r.id, "APPROVED"), "Отзыв на сайте")}>
                            <Check className="mr-1 h-4 w-4" /> Опубликовать
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy === r.id}
                          onClick={() => run(r.id, () => moderateReview(r.id, "REJECTED"), r.status === "APPROVED" ? "Снято с сайта" : "Отклонено")}
                        >
                          <X className="mr-1 h-4 w-4" /> {r.status === "APPROVED" ? "Снять с сайта" : "Отклонить"}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </DashboardLayout>
  );
};

export default Moderation;
