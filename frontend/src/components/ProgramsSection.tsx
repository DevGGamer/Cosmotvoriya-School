import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Reveal, SectionHeading, SectionShell } from '@/components/landing/Section';
import { CTA_LABEL, scrollToEnrollment } from '@/components/landing/cta';
import { fetchPublicCourses, type PublicCourse } from '@/api/cms';
import { ArrowRight } from 'lucide-react';
import VoxelPlanet from '@/components/space/VoxelPlanet';
import PlanetSystem from '@/components/space/PlanetSystem';
import { SITE } from '@/lib/site';

const FROM = '#7c3aed';
const TO = '#06b6d4';

interface CardData {
  slug: string;
  title: string;
  description: string;
  age: string;
  level: string;
  skills: string[];
  icon: string;
  from: string;
  to: string;
  planetType?: string | null;
}

const hex = (v: string | null, fallback: string) => (v && /^#/.test(v) ? v : fallback);

const toCard = (c: PublicCourse): CardData => ({
  slug: c.slug,
  title: c.title,
  description: c.description,
  age: c.ageRange ?? '',
  level: c.difficulty ?? '',
  skills: c.skills ?? [],
  icon: c.icon || '🚀',
  from: hex(c.colorFrom, FROM),
  to: hex(c.colorTo, TO),
  planetType: c.planetType,
});

const CourseCard = ({ card, index }: { card: CardData; index: number }) => (
  <Reveal delay={index * 0.08} className="w-full sm:w-[340px]">
    <Card variant="glass" className="overflow-hidden group h-full flex flex-col hover:border-primary/40 transition-colors duration-300">
      <CardContent className="p-6 flex flex-col flex-1">
        <div className="mb-4">
          {/* The course's planet — the same one as in the system above and on the course map. */}
          <VoxelPlanet seed={card.slug} from={card.from} to={card.to} type={card.planetType} size={64} title={`Планета курса «${card.title}»`} />
        </div>

        <div className="flex items-center gap-2 mb-2">
          {card.level && (
            <span className="px-2.5 py-1 rounded-full text-sm font-bold bg-primary/15 text-primary">
              {card.level}
            </span>
          )}
          {card.age && <span className="text-sm text-muted-foreground">{card.age}</span>}
        </div>

        <h3 className="font-heading text-xl font-bold text-foreground mb-2">{card.title}</h3>
        <p className="text-base text-muted-foreground mb-4 line-clamp-3 leading-relaxed">{card.description}</p>

        <div className="flex flex-wrap gap-2 mb-5">
          {card.skills.map((skill) => (
            <span key={skill} className="px-3 py-1 rounded-full text-sm bg-muted/60 text-muted-foreground">
              {skill}
            </span>
          ))}
        </div>

        <Link to={`/course/${card.slug}`} className="mt-auto">
          <Button variant="outline" className="w-full group/btn">
            Программа курса
            <ArrowRight className="w-4 h-4 group-hover/btn:translate-x-1 transition-transform" />
          </Button>
        </Link>
      </CardContent>
    </Card>
  </Reveal>
);

const SkeletonCard = () => (
  <div className="w-full sm:w-[340px] rounded-2xl glass-card overflow-hidden animate-pulse">
    <div className="h-1.5 bg-muted" />
    <div className="p-6 space-y-4">
      <div className="w-14 h-14 rounded-2xl bg-muted" />
      <div className="h-5 w-2/3 bg-muted rounded" />
      <div className="h-4 w-1/3 bg-muted rounded" />
      <div className="h-16 bg-muted/60 rounded" />
    </div>
  </div>
);

const ProgramsSection = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['public-courses'],
    queryFn: fetchPublicCourses,
    staleTime: 60_000,
    retry: false,
  });

  const cards: CardData[] = (data ?? []).map(toCard);

  return (
    <SectionShell id="programs">
      <SectionHeading
        eyebrow="Курсы"
        title="Планеты"
        accent={SITE.brandGen}
        subtitle="Не знаете, с какой начать? На бесплатном уроке преподаватель определит уровень и подскажет."
      />

      {cards.length > 0 && (
        <Reveal className="max-w-4xl mx-auto mb-8 md:mb-12">
          <PlanetSystem
            centerLabel={SITE.brand}
            bodies={cards.map((c) => ({ id: c.slug, seed: c.slug, label: c.title, from: c.from, to: c.to, type: c.planetType, href: `/course/${c.slug}` }))}
          />
        </Reveal>
      )}

      <div className="flex flex-wrap justify-center gap-6 max-w-5xl mx-auto">
        {isLoading ? (
          <>
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </>
        ) : cards.length > 0 ? (
          cards.map((card, i) => <CourseCard key={card.slug} card={card} index={i} />)
        ) : (
          // No published courses yet — say so honestly instead of showing made-up ones.
          <div className="w-full max-w-xl rounded-2xl border border-border/70 bg-card/60 p-6 text-center">
            <p className="text-lg font-bold text-foreground mb-2">Курсы скоро появятся здесь</p>
            <p className="text-base text-muted-foreground mb-5">
              Пока программа подбирается индивидуально — оставьте заявку, и мы расскажем, с чего начать.
            </p>
            <Button variant="cosmic" onClick={scrollToEnrollment}>
              {CTA_LABEL}
            </Button>
          </div>
        )}
      </div>
    </SectionShell>
  );
};

export default ProgramsSection;
