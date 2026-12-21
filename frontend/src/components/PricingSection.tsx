import { Button } from '@/components/ui/button';
import { Reveal, SectionHeading, SectionShell } from '@/components/landing/Section';
import { CTA_LABEL, scrollToEnrollment } from '@/components/landing/cta';
import { Check } from 'lucide-react';

/**
 * Learning formats. The school has NO group classes: one-on-one lessons, or self-study
 * with or without teacher consultations. Features list only what the platform really does.
 *
 * Prices: only the one-on-one figure existed before; the self-study prices are not known yet
 * (price: null shows «цену назовёт менеджер»). Fill them in — never guess.
 */
interface Plan {
  name: string;
  note: string;
  price: string | null;
  features: string[];
}

const plans: Plan[] = [
  {
    name: 'Самостоятельно',
    note: 'В своём темпе, без преподавателя',
    price: null,
    features: ['Уроки-локации и задания в кабинете', 'Тесты проверяются сразу', 'Карта курса, монеты и достижения'],
  },
  {
    name: 'С консультацией',
    note: 'Сам учится — преподаватель помогает',
    price: null,
    features: ['Всё из «Самостоятельно»', 'Преподаватель проверяет задания и пишет разбор', 'Консультации с преподавателем онлайн'],
  },
  {
    name: 'Индивидуально',
    note: '8 занятий в месяц, один на один',
    price: '12 900',
    features: ['Занятия с преподавателем по расписанию', 'Программа и темп под ребёнка', 'Разбор каждого задания'],
  },
];

const PricingSection = () => (
  <SectionShell id="pricing">
    <SectionHeading
      eyebrow="Форматы и цены"
      title="Как заниматься"
      subtitle="Выберите, сколько помощи преподавателя нужно ребёнку. Перед оплатой — бесплатный урок: решение принимаете после него."
    />

    <div className="grid md:grid-cols-3 gap-3 md:gap-6 max-w-5xl mx-auto">
      {plans.map((plan, i) => (
        <Reveal key={plan.name} delay={i * 0.06}>
          <div className="relative h-full rounded-2xl p-5 md:p-7 flex flex-col border border-border/70 bg-card/60">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 md:block">
              <h3 className="font-heading text-xl font-bold text-foreground">{plan.name}</h3>
              {plan.price ? (
                <p className="md:mt-3 whitespace-nowrap">
                  <span className="font-heading text-3xl md:text-4xl font-bold text-foreground">{plan.price}</span>
                  <span className="text-muted-foreground"> ₽/мес</span>
                </p>
              ) : (
                <p className="md:mt-3 text-base font-semibold text-foreground">Цену назовёт менеджер</p>
              )}
            </div>
            <p className="text-base text-muted-foreground mt-1 mb-4">{plan.note}</p>
            <ul className="space-y-2">
              {plan.features.map((f) => (
                <li key={f} className="flex items-start gap-2.5 text-base text-foreground">
                  <Check className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                  {f}
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      ))}
    </div>

    <Reveal delay={0.1} className="text-center mt-6 md:mt-10">
      <Button variant="cosmic" size="lg" onClick={scrollToEnrollment} className="w-full sm:w-auto whitespace-normal">
        {CTA_LABEL}
      </Button>
    </Reveal>
  </SectionShell>
);

export default PricingSection;
