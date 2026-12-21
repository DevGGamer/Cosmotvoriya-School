import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Reveal, Eyebrow } from '@/components/landing/Section';
import { CTA_LABEL } from '@/components/landing/cta';
import { useToast } from '@/hooks/use-toast';
import { CheckCircle2, Check } from 'lucide-react';
import { submitLead } from '@/api/cms';
import { getApiErrorMessage } from '@/api';

const schema = z.object({
  parentName: z.string().trim().min(1, 'Укажите ваше имя'),
  childName: z.string().trim().min(1, 'Укажите имя ребёнка'),
  childAge: z.string().min(1, 'Укажите возраст'),
  phone: z.string().trim().min(5, 'Укажите телефон'),
  email: z.string().email('Проверьте email').optional().or(z.literal('')),
  // 152-ФЗ: a separate, unticked-by-default consent checkbox.
  consent: z.boolean().refine((v) => v, 'Без согласия мы не сможем связаться с вами'),
  website: z.string().optional(), // honeypot — must stay empty
});

type FormValues = z.infer<typeof schema>;

const fieldError = 'text-sm text-destructive mt-1';
const label = 'block text-base font-semibold text-foreground mb-1.5';

const BENEFITS = [
  'Бесплатно и без обязательств',
  'Познакомитесь с преподавателем',
  'Узнаете, какой курс подойдёт ребёнку',
];

const EnrollmentSection = () => {
  const { toast } = useToast();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isSubmitSuccessful },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { parentName: '', childName: '', childAge: '', phone: '', email: '', consent: false, website: '' },
  });

  const onSubmit = async (values: FormValues) => {
    try {
      await submitLead({
        name: values.parentName,
        childName: values.childName,
        childAge: values.childAge ? Number(values.childAge) : null,
        phone: values.phone,
        email: values.email || undefined,
        consent: true,
        website: values.website,
      });
      reset();
    } catch (e) {
      toast({
        title: 'Заявка не отправилась',
        description: getApiErrorMessage(e, 'Попробуйте ещё раз через минуту'),
        variant: 'destructive',
      });
      throw e; // keep isSubmitSuccessful false
    }
  };

  return (
    <section id="enrollment" className="relative scroll-mt-16 py-12 md:py-24">
      <div className="container mx-auto px-4">
        <div className="grid lg:grid-cols-[0.9fr_1.1fr] gap-8 lg:gap-14 items-start max-w-5xl mx-auto">
          <Reveal className="min-w-0">
            <Eyebrow>Запись</Eyebrow>
            <h2 className="font-heading text-[26px] md:text-4xl font-bold leading-[1.15] mt-3 mb-4">
              {CTA_LABEL}
            </h2>
            <p className="text-lg text-muted-foreground mb-5 leading-relaxed">
              Оставьте контакты — менеджер позвонит, ответит на вопросы и подберёт удобное время урока.
            </p>
            <ul className="space-y-2">
              {BENEFITS.map((b) => (
                <li key={b} className="flex items-center gap-2.5 text-base text-foreground">
                  <Check className="w-5 h-5 text-primary shrink-0" />
                  {b}
                </li>
              ))}
            </ul>
          </Reveal>

          <Reveal delay={0.08} className="min-w-0">
            <div className="rounded-2xl border border-border bg-card p-5 md:p-8 shadow-[var(--shadow-card)]">
              <AnimatePresence mode="wait">
                {isSubmitSuccessful ? (
                  <motion.div
                    key="success"
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    className="py-6 text-center"
                    role="status"
                  >
                    <CheckCircle2 className="w-16 h-16 mx-auto mb-4 text-primary" />
                    <h3 className="font-heading text-2xl font-bold mb-2 text-foreground">Заявка отправлена</h3>
                    <p className="text-base text-muted-foreground mb-6">
                      Мы позвоним вам, чтобы договориться о времени бесплатного урока.
                    </p>
                    <Button variant="outline" onClick={() => reset()}>
                      Записать ещё одного ребёнка
                    </Button>
                  </motion.div>
                ) : (
                  <motion.form
                    key="form"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onSubmit={handleSubmit(onSubmit)}
                    className="space-y-4"
                    noValidate
                  >
                    {/* Honeypot — hidden from humans */}
                    <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" {...register('website')} />

                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="lead-parent" className={label}>Ваше имя</label>
                        <Input id="lead-parent" autoComplete="name" className="h-12 text-base" {...register('parentName')} />
                        {errors.parentName && <p className={fieldError}>{errors.parentName.message}</p>}
                      </div>
                      <div>
                        <label htmlFor="lead-phone" className={label}>Телефон</label>
                        <Input id="lead-phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="+7" className="h-12 text-base" {...register('phone')} />
                        {errors.phone && <p className={fieldError}>{errors.phone.message}</p>}
                      </div>
                    </div>

                    <div className="grid grid-cols-[1fr_96px] sm:grid-cols-[1fr_120px] gap-4">
                      <div className="min-w-0">
                        <label htmlFor="lead-child" className={label}>Имя ребёнка</label>
                        <Input id="lead-child" className="h-12 text-base" {...register('childName')} />
                        {errors.childName && <p className={fieldError}>{errors.childName.message}</p>}
                      </div>
                      <div>
                        <label htmlFor="lead-age" className={label}>Возраст</label>
                        <Input id="lead-age" type="number" inputMode="numeric" min="6" max="18" className="h-12 text-base" {...register('childAge')} />
                        {errors.childAge && <p className={fieldError}>{errors.childAge.message}</p>}
                      </div>
                    </div>

                    <div>
                      <label htmlFor="lead-email" className={label}>
                        Email <span className="font-normal text-muted-foreground">— если удобнее писать</span>
                      </label>
                      <Input id="lead-email" type="email" autoComplete="email" className="h-12 text-base" {...register('email')} />
                      {errors.email && <p className={fieldError}>{errors.email.message}</p>}
                    </div>

                    <div>
                      <label className="flex items-start gap-3 cursor-pointer text-base text-muted-foreground leading-snug">
                        <input
                          type="checkbox"
                          className="mt-0.5 w-5 h-5 shrink-0 accent-[hsl(var(--primary))] cursor-pointer"
                          {...register('consent')}
                        />
                        <span>
                          Даю{' '}
                          <Link to="/consent" target="_blank" className="text-primary underline underline-offset-2">
                            согласие на обработку персональных данных
                          </Link>{' '}
                          и принимаю{' '}
                          <Link to="/privacy" target="_blank" className="text-primary underline underline-offset-2">
                            политику конфиденциальности
                          </Link>
                        </span>
                      </label>
                      {errors.consent && <p className={fieldError}>{errors.consent.message}</p>}
                    </div>

                    <Button type="submit" variant="cosmic" size="xl" className="w-full whitespace-normal" disabled={isSubmitting}>
                      {isSubmitting ? 'Отправляем…' : CTA_LABEL}
                    </Button>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
};

export default EnrollmentSection;
