import { Reveal, SectionHeading, SectionShell } from '@/components/landing/Section';
import { Video, Clapperboard, ClipboardCheck, Orbit, Users } from 'lucide-react';

/** What a week of learning looks like — only things the platform really does. */
const STEPS = [
  {
    icon: Video,
    title: 'Преподаватель рядом',
    text: 'Один на один по видеосвязи или консультации, когда нужна помощь.',
  },
  {
    icon: Clapperboard,
    title: 'Урок — новая локация',
    text: 'Сюжетное видео ставит задачу, обучающее показывает, как её решить.',
  },
  {
    icon: ClipboardCheck,
    title: 'Домашнее задание',
    text: 'Тесты проверяются сразу, код проверяет преподаватель и пишет разбор.',
  },
  {
    icon: Orbit,
    title: 'Своя звёздная система',
    text: 'Каждый проект ребёнка — новая планета в его системе.',
  },
];

const HowItWorksSection = () => (
  <SectionShell id="how">
    <SectionHeading
      eyebrow="Как учимся"
      title="Путешествие по вселенной,"
      accent="которое остаётся учёбой"
      subtitle="Понятные уроки, преподаватель, когда он нужен, и видимый прогресс."
    />

    <ol className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-5">
      {STEPS.map((s, i) => (
        <Reveal key={s.title} delay={i * 0.06}>
          <li className="h-full flex lg:flex-col gap-4 rounded-2xl border border-border/70 bg-card/60 p-4 md:p-6">
            <div className="w-12 h-12 shrink-0 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
              <s.icon className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h3 className="font-heading text-lg font-bold text-foreground mb-1.5">
                <span className="text-primary mr-1.5">{i + 1}.</span>
                {s.title}
              </h3>
              <p className="text-base text-muted-foreground leading-relaxed">{s.text}</p>
            </div>
          </li>
        </Reveal>
      ))}
    </ol>

    <Reveal delay={0.1}>
      <div className="mt-4 md:mt-6 flex items-start gap-4 rounded-2xl border border-primary/30 bg-primary/10 p-4 md:p-6">
        <Users className="w-6 h-6 text-primary shrink-0 mt-0.5" />
        <p className="text-base text-foreground leading-relaxed">
          <b>У родителя — свой кабинет.</b>{' '}
          <span className="text-muted-foreground">
            Расписание, пройденные уроки, оценки и комментарии преподавателя к домашним заданиям.
          </span>
        </p>
      </div>
    </Reveal>
  </SectionShell>
);

export default HowItWorksSection;
