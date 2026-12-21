import { useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import Logo from "@/components/brand/Logo";
import { SITE, hasLegalDetails } from "@/lib/site";

/** A legal detail from SITE.legal, or a visible gap — never an invented value. */
export const Val = ({ v, label }: { v: string; label: string }) =>
  v ? (
    <>{v}</>
  ) : (
    <mark className="rounded bg-amber-400/20 px-1 text-amber-200">[{label}: не указано]</mark>
  );

export const Operator = () => <Val v={SITE.legal.name} label="наименование оператора" />;
export const OperatorEmail = () => <Val v={SITE.legal.email} label="email для обращений" />;
export const SiteUrl = () => <Val v={SITE.url} label="адрес сайта" />;

export const Requisites = () => (
  <ul>
    <li>
      Наименование: <Operator />
    </li>
    <li>
      ИНН: <Val v={SITE.legal.inn} label="ИНН" />
    </li>
    <li>
      ОГРН / ОГРНИП: <Val v={SITE.legal.ogrn} label="ОГРН" />
    </li>
    <li>
      Адрес: <Val v={SITE.legal.address} label="адрес" />
    </li>
    <li>
      Email: <OperatorEmail />
    </li>
  </ul>
);

const DOCS = [
  { to: "/privacy", label: "Политика конфиденциальности" },
  { to: "/consent", label: "Согласие на обработку данных" },
  { to: "/offer", label: "Публичная оферта" },
];

const LegalPage = ({ title, children }: { title: string; children: ReactNode }) => {
  useEffect(() => {
    document.title = `${title} — ${SITE.brand}`;
    window.scrollTo(0, 0);
  }, [title]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border/60">
        <div className="mx-auto max-w-3xl px-4 py-4 flex items-center justify-between gap-4">
          <Logo />
          <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4" /> На главную
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="font-heading text-[22px] sm:text-3xl md:text-4xl font-bold leading-tight mb-3">{title}</h1>
        <p className="text-muted-foreground mb-8">
          Редакция от <Val v={SITE.legal.effectiveDate} label="дата" />
        </p>

        {!hasLegalDetails() && (
          <div className="mb-8 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4 text-amber-100">
            Документ готовится к публикации: реквизиты школы будут добавлены до начала приёма заявок.
          </div>
        )}

        <article className="legal space-y-4 text-[17px] leading-relaxed">{children}</article>

        <nav className="mt-12 pt-6 border-t border-border/60 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {DOCS.map((d) => (
            <Link key={d.to} to={d.to} className="text-muted-foreground hover:text-foreground">
              {d.label}
            </Link>
          ))}
        </nav>
      </main>
    </div>
  );
};

export default LegalPage;
