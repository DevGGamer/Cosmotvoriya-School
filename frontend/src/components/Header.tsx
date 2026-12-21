import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Menu, X } from 'lucide-react';
import Logo from '@/components/brand/Logo';
import { CTA_LABEL, CTA_SHORT } from '@/components/landing/cta';

const NAV = [
  { label: 'Как учимся', href: '#how' },
  { label: 'Курсы', href: '#programs' },
  { label: 'Тарифы', href: '#pricing' },
  { label: 'Вопросы', href: '#faq' },
];

/**
 * Phone-only bar with the single CTA. Appears after the first screen, hides while the
 * enrollment form itself is on screen (no point pointing at what you already see).
 */
const MobileCta = ({ go }: { go: (href: string) => void }) => {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let formVisible = false;
    const form = document.querySelector('#enrollment');
    const update = () => setShow(window.scrollY > window.innerHeight * 0.8 && !formVisible);
    const io = form
      ? new IntersectionObserver(([e]) => {
          formVisible = e.isIntersecting;
          update();
        })
      : null;
    if (form && io) io.observe(form);
    window.addEventListener('scroll', update, { passive: true });
    update();
    return () => {
      io?.disconnect();
      window.removeEventListener('scroll', update);
    };
  }, []);

  return (
    <div
      // Safe-area padding keeps the button above the phone's home bar / navigation buttons
      // (with viewport-fit=cover in index.html the page reaches the screen edge).
      className={`md:hidden fixed inset-x-0 bottom-0 z-40 px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] bg-background/95 border-t border-border backdrop-blur transition-transform duration-300 ${
        show ? 'translate-y-0' : 'translate-y-full'
      }`}
      aria-hidden={!show}
    >
      <Button variant="cosmic" size="lg" className="w-full" tabIndex={show ? 0 : -1} onClick={() => go('#enrollment')}>
        {CTA_LABEL}
      </Button>
    </div>
  );
};

const Header = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  /** Scroll on the landing; from another page (course page) go to the landing section. */
  const go = (href: string) => {
    setIsMenuOpen(false);
    const el = document.querySelector(href);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
    else navigate(`/${href}`);
  };

  return (
    <>
      <header
        className={`fixed top-0 left-0 right-0 z-50 transition-colors duration-300 ${
          scrolled || isMenuOpen ? 'bg-background/95 backdrop-blur border-b border-border/60' : 'bg-transparent border-b border-transparent'
        }`}
      >
        <div className="container mx-auto px-4">
          <div className="flex items-center justify-between h-16 md:h-[72px] gap-3">
            <Logo />

            <nav className="hidden lg:flex items-center gap-1" aria-label="Разделы">
              {NAV.map((item) => (
                <button
                  key={item.href}
                  onClick={() => go(item.href)}
                  className="px-3.5 py-2 text-base font-semibold text-muted-foreground hover:text-foreground transition-colors rounded-lg"
                >
                  {item.label}
                </button>
              ))}
            </nav>

            <div className="flex items-center gap-2 sm:gap-3">
              <Button variant="ghost" size="sm" className="hidden md:inline-flex text-base" onClick={() => navigate('/login')}>
                Войти
              </Button>
              <Button variant="cosmic" size="sm" className="hidden sm:inline-flex text-base" onClick={() => go('#enrollment')}>
                {CTA_SHORT}
              </Button>
              <button
                className="lg:hidden p-2 text-foreground"
                onClick={() => setIsMenuOpen(!isMenuOpen)}
                aria-label={isMenuOpen ? 'Закрыть меню' : 'Меню'}
                aria-expanded={isMenuOpen}
              >
                {isMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
              </button>
            </div>
          </div>

          {isMenuOpen && (
            <nav className="lg:hidden pb-4 border-t border-border/50 animate-fade-in" aria-label="Разделы">
              <div className="flex flex-col gap-1 pt-2">
                {NAV.map((item) => (
                  <button
                    key={item.href}
                    onClick={() => go(item.href)}
                    className="px-4 py-3 text-left text-lg font-semibold text-foreground hover:bg-card/60 rounded-lg transition-colors"
                  >
                    {item.label}
                  </button>
                ))}
                <div className="flex flex-col gap-2 mt-3">
                  <Button variant="cosmic" size="lg" onClick={() => go('#enrollment')}>
                    {CTA_LABEL}
                  </Button>
                  <Button variant="outline" size="lg" onClick={() => navigate('/login')}>
                    Войти в личный кабинет
                  </Button>
                </div>
              </div>
            </nav>
          )}
        </div>
      </header>
      <MobileCta go={go} />
    </>
  );
};

export default Header;
