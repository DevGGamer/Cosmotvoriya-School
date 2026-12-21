import { Link } from 'react-router-dom';
import { ArrowUpRight, Mail, Phone, Send } from 'lucide-react';
import Logo from '@/components/brand/Logo';
import { Button } from '@/components/ui/button';
import { SITE, telegramUrl } from '@/lib/site';

const SCHOOL = [
  { label: 'Как учимся', href: '/#how' },
  { label: 'Курсы', href: '/#programs' },
  { label: 'Тарифы', href: '/#pricing' },
  { label: 'Вопросы', href: '/#faq' },
  { label: 'Записаться на бесплатный урок', href: '/#enrollment' },
];

const LEGAL = [
  { label: 'Политика конфиденциальности', to: '/privacy' },
  { label: 'Согласие на обработку данных', to: '/consent' },
  { label: 'Публичная оферта', to: '/offer' },
];

const heading = 'text-sm font-bold uppercase tracking-wide text-foreground/60 mb-4';
const linkCls = 'text-base text-muted-foreground hover:text-foreground transition-colors';

const Footer = () => {
  const { phone, email, telegram } = SITE.contacts;
  const hasContacts = Boolean(phone || email || telegram);
  const { name, inn, ogrn } = SITE.legal;
  const requisites = [name, inn && `ИНН ${inn}`, ogrn && `ОГРН ${ogrn}`].filter(Boolean).join(' · ');

  return (
    <footer className="relative mt-8 border-t border-border/60 bg-[hsl(248_45%_6%)] pt-10 md:pt-14 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-10">
      <div className="container mx-auto px-4">
        <div className={`grid grid-cols-2 gap-x-6 gap-y-8 md:gap-10 ${hasContacts ? 'lg:grid-cols-[1.3fr_1fr_1fr_1fr]' : 'lg:grid-cols-[1.4fr_1fr_1fr]'}`}>
          {/* Brand */}
          <div className="col-span-2 lg:col-span-1 max-w-sm">
            <Logo />
            <p className="mt-4 text-base text-muted-foreground leading-relaxed">
              Онлайн-школа программирования и дизайна для детей 8–17 лет.
            </p>
            <Button asChild variant="outline" className="mt-5 hidden md:inline-flex">
              <Link to="/login">
                Войти в личный кабинет
                <ArrowUpRight className="w-4 h-4" />
              </Link>
            </Button>
          </div>

          <nav aria-label="Школа">
            <p className={heading}>Школа</p>
            <ul className="space-y-2.5">
              {SCHOOL.map((item) => (
                <li key={item.href}>
                  <a href={item.href} className={linkCls}>
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Документы">
            <p className={heading}>Документы</p>
            <ul className="space-y-2.5">
              {LEGAL.map((l) => (
                <li key={l.to}>
                  <Link to={l.to} className={linkCls}>
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Contacts come from lib/site.ts — the column appears once they are filled in. */}
          {hasContacts && (
            <div className="col-span-2 lg:col-span-1">
              <p className={heading}>Контакты</p>
              <ul className="space-y-3">
                {phone && (
                  <li>
                    <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-2.5 text-base text-foreground hover:text-primary">
                      <Phone className="w-4 h-4 text-primary shrink-0" /> {phone}
                    </a>
                  </li>
                )}
                {email && (
                  <li>
                    <a href={`mailto:${email}`} className="inline-flex items-center gap-2.5 text-base text-foreground hover:text-primary break-all">
                      <Mail className="w-4 h-4 text-primary shrink-0" /> {email}
                    </a>
                  </li>
                )}
                {telegram && (
                  <li>
                    <a href={telegramUrl(telegram)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2.5 text-base text-foreground hover:text-primary">
                      <Send className="w-4 h-4 text-primary shrink-0" /> Telegram
                    </a>
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>

        <div className="mt-8 md:mt-12 pt-6 border-t border-border/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm text-muted-foreground">
          <p>
            © {new Date().getFullYear()} {SITE.brand}
          </p>
          {requisites && <p>{requisites}</p>}
        </div>
      </div>
    </footer>
  );
};

export default Footer;
