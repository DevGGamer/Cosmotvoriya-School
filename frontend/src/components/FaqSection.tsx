import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Reveal, SectionHeading, SectionShell } from '@/components/landing/Section';

/** Answers describe what the platform and the school really do — keep them that way. */
const FAQ = [
  {
    q: 'С какого возраста можно начинать?',
    a: 'Мы занимаемся с детьми 8–17 лет. Программу подбираем под возраст и уровень: младшим — больше игровых задач, старшим — настоящие языки программирования и собственные проекты.',
  },
  {
    q: 'Есть групповые занятия?',
    a: 'Нет, только индивидуальный формат. Можно заниматься один на один с преподавателем по расписанию или учиться самостоятельно по урокам в кабинете — с консультациями преподавателя или без них.',
  },
  {
    q: 'Нужен ли опыт программирования?',
    a: 'Нет. Большинство детей начинают с нуля. Сложность растёт постепенно, а на занятиях и консультациях преподаватель помогает там, где трудно.',
  },
  {
    q: 'Как проходит бесплатный урок?',
    a: 'Онлайн, по видеосвязи. Преподаватель знакомится с ребёнком, определяет уровень и вместе с ним собирает первую мини-игру. После урока менеджер расскажет, какой курс подойдёт. Платить ничего не нужно.',
  },
  {
    q: 'Что нужно для занятий?',
    a: 'Компьютер или ноутбук с интернетом, браузер, наушники и микрофон. Уроки, задания и расписание — в личном кабинете на сайте, ничего устанавливать не нужно.',
  },
  {
    q: 'Как родитель видит успехи?',
    a: 'У родителя свой вход в кабинет: там расписание, пройденные уроки, достижения, проекты ребёнка и комментарии преподавателя к домашним заданиям.',
  },
  {
    q: 'Что если занятие пропущено?',
    a: 'Видео уроков остаются в кабинете — материал можно пройти в удобное время. Индивидуальное занятие можно перенести, если предупредить заранее.',
  },
];

const FaqSection = () => (
  <SectionShell id="faq">
    <SectionHeading eyebrow="Вопросы" title="Частые вопросы" />

    <Reveal className="max-w-3xl mx-auto">
      <div className="rounded-2xl border border-border/70 bg-card/60 px-4 md:px-8">
        <Accordion type="single" collapsible className="w-full">
          {FAQ.map((item, i) => (
            <AccordionItem key={i} value={`item-${i}`} className="border-border/50 last:border-b-0">
              <AccordionTrigger className="text-left text-base md:text-lg font-bold text-foreground hover:no-underline hover:text-primary py-4">
                {item.q}
              </AccordionTrigger>
              <AccordionContent className="text-muted-foreground leading-relaxed text-base">{item.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </Reveal>
  </SectionShell>
);

export default FaqSection;
