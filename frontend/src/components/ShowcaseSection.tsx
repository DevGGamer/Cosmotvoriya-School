import { useQuery } from '@tanstack/react-query';
import { safeHref } from "@/lib/utils";
import { ExternalLink, Star } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Reveal, SectionHeading, SectionShell } from '@/components/landing/Section';
import VoxelPlanet from '@/components/space/VoxelPlanet';
import { seedColors } from '@/components/space/PixelPlanet';
import { fetchShowcase } from '@/api/showcase';

/**
 * Only real content: student projects shown with a parent's consent and approved by a
 * methodologist, reviews approved by a manager. Empty → the section is not rendered at all.
 */
export const StudentProjectsSection = () => {
  const { data } = useQuery({ queryKey: ['public-showcase'], queryFn: fetchShowcase, staleTime: 5 * 60_000 });
  const projects = data?.projects ?? [];
  if (!projects.length) return null;
  return (
    <SectionShell id="projects">
      <SectionHeading eyebrow="Проекты учеников" title="Что создают" accent="наши ученики" subtitle="Каждый проект — планета в собственной системе ученика. Показываем с согласия родителей." />
      <div className="flex flex-wrap justify-center gap-4">
        {projects.map((p, i) => {
          const [from, to] = p.colorFrom && p.colorTo ? [p.colorFrom, p.colorTo] : seedColors(p.id);
          return (
            <Reveal key={p.id} delay={i * 0.06} className="w-full sm:w-[300px]">
              <Card variant="glass" className="h-full">
                <CardContent className="flex h-full flex-col p-6">
                  <VoxelPlanet seed={p.id} from={from} to={to} type={p.planetType} size={64} title={`Планета проекта «${p.title}»`} />
                  <h3 className="mt-4 font-heading text-lg font-bold text-foreground">{p.title}</h3>
                  <p className="text-sm text-muted-foreground">
                    {p.author}
                    {p.age ? `, ${p.age} лет` : ''}
                  </p>
                  {p.description && <p className="mt-3 line-clamp-4 text-base leading-relaxed text-muted-foreground">{p.description}</p>}
                  {p.linkUrl && (
                    <a href={safeHref(p.linkUrl)} target="_blank" rel="noopener noreferrer nofollow" className="mt-auto inline-flex items-center gap-1.5 pt-4 text-base text-primary hover:underline">
                      Открыть проект <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </CardContent>
              </Card>
            </Reveal>
          );
        })}
      </div>
    </SectionShell>
  );
};

export const ReviewsSection = () => {
  const { data } = useQuery({ queryKey: ['public-showcase'], queryFn: fetchShowcase, staleTime: 5 * 60_000 });
  const reviews = data?.reviews ?? [];
  if (!reviews.length) return null;
  return (
    <SectionShell id="reviews">
      <SectionHeading eyebrow="Отзывы" title="Что говорят" accent="родители" />
      <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-2">
        {reviews.map((r, i) => (
          <Reveal key={r.id} delay={i * 0.06}>
            <Card variant="glass" className="h-full">
              <CardContent className="p-6">
                {r.rating ? (
                  <div className="mb-3 flex gap-0.5" aria-label={`Оценка ${r.rating} из 5`}>
                    {Array.from({ length: 5 }, (_, k) => (
                      <Star key={k} className={`h-4 w-4 ${k < r.rating! ? 'fill-primary text-primary' : 'text-muted-foreground/40'}`} />
                    ))}
                  </div>
                ) : null}
                <p className="whitespace-pre-line text-base leading-relaxed text-foreground">«{r.text}»</p>
                <p className="mt-4 text-sm text-muted-foreground">
                  {r.authorName} · {new Date(r.createdAt).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}
                </p>
              </CardContent>
            </Card>
          </Reveal>
        ))}
      </div>
    </SectionShell>
  );
};
