import { ReactNode, useEffect, useState } from "react";
import TelegramPrompt from "@/components/telegram/TelegramPrompt";
import FeedbackPrompt from "@/components/feedback/FeedbackPrompt";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import StarField from "@/components/StarField";
import NotificationBell from "@/components/dashboard/NotificationBell";
import { useAuth } from "@/contexts/AuthContext";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { LogoMark } from "@/components/brand/Logo";
import { SITE } from "@/lib/site";
import {
  LayoutDashboard,
  Orbit,
  BookOpen,
  Library,
  GraduationCap,
  ClipboardCheck,
  Inbox,
  Shield,
  TrendingUp,
  Calendar,
  Trophy,
  Users,
  Contact,
  BarChart3,
  Sparkles,
  ShoppingBag,
  ChevronLeft,
  Menu,
  X,
  LogOut,
  User,
  Megaphone,
  Star,
} from "lucide-react";

interface DashboardLayoutProps {
  children: ReactNode;
  title?: string;
  showBack?: boolean;
}

type NavItem = { path: string; label: string; icon: typeof LayoutDashboard; roles: Role[] };

const ALL: Role[] = ["admin", "methodologist", "manager", "teacher", "student", "parent"];

const NAV: NavItem[] = [
  { path: "/dashboard", label: "Главная", icon: LayoutDashboard, roles: ALL },
  { path: "/dashboard/courses", label: "Мои курсы", icon: BookOpen, roles: ["student"] },
  { path: "/dashboard/children", label: "Мои дети", icon: Users, roles: ["parent"] },
  { path: "/dashboard/methodologist", label: "Курсы", icon: GraduationCap, roles: ["admin", "methodologist"] },
  { path: "/dashboard/catalog", label: "Каталог", icon: Library, roles: ["admin", "manager"] },
  { path: "/dashboard/review", label: "Проверка ДЗ", icon: ClipboardCheck, roles: ["teacher"] },
  { path: "/dashboard/my-students", label: "Мои ученики", icon: Contact, roles: ["teacher"] },
  { path: "/dashboard/trials", label: "Пробные занятия", icon: Sparkles, roles: ["teacher"] },
  { path: "/dashboard/leads", label: "Заявки", icon: Inbox, roles: ["admin", "manager"] },
  { path: "/dashboard/clients", label: "Клиенты", icon: Contact, roles: ["admin", "manager"] },
  { path: "/dashboard/analytics", label: "Аналитика", icon: BarChart3, roles: ["admin", "manager"] },
  { path: "/dashboard/admin", label: "Пользователи", icon: Shield, roles: ["admin"] },
  { path: "/dashboard/achievements-admin", label: "Достижения", icon: Trophy, roles: ["admin"] },
  { path: "/dashboard/progress", label: "Прогресс", icon: TrendingUp, roles: ["student"] },
  { path: "/dashboard/schedule", label: "Расписание", icon: Calendar, roles: ["student", "parent", "teacher", "manager", "admin"] },
  { path: "/dashboard/projects", label: "Моя система", icon: Orbit, roles: ["student"] },
  { path: "/dashboard/achievements", label: "Достижения", icon: Trophy, roles: ["student"] },
  { path: "/dashboard/shop", label: "Магазин", icon: ShoppingBag, roles: ["student"] },
  { path: "/dashboard/shop-admin", label: "Магазин", icon: ShoppingBag, roles: ["admin"] },
  { path: "/dashboard/moderation", label: "На сайт", icon: Megaphone, roles: ["admin", "methodologist", "manager"] },
  { path: "/dashboard/platform-feedback", label: "Оценка платформы", icon: Star, roles: ["admin"] },
];

const isActive = (pathname: string, path: string) =>
  path === "/dashboard" ? pathname === "/dashboard" : pathname === path || pathname.startsWith(path + "/");

const DashboardLayout = ({ children, title, showBack = false }: DashboardLayoutProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Larger cabinet type scale (see html.cabinet in index.css); on <html> so portals get it too.
  useEffect(() => {
    document.documentElement.classList.add("cabinet");
    return () => document.documentElement.classList.remove("cabinet");
  }, []);

  if (!user) return null;

  const items = NAV.filter((i) => i.roles.includes(user.role as Role));
  const activeItem = [...items].reverse().find((i) => isActive(location.pathname, i.path));
  const pageTitle = title ?? activeItem?.label ?? "Кабинет";

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  const Sidebar = ({ onNavigate }: { onNavigate?: () => void }) => (
    <div className="flex flex-col h-full">
      <Link
        to="/dashboard"
        onClick={onNavigate}
        className="flex items-center gap-2.5 h-16 px-5 border-b border-border/40 shrink-0"
      >
        <LogoMark className="w-8 h-8" />
        <span className="font-heading font-bold text-lg tracking-tight text-foreground">{SITE.brand}</span>
      </Link>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {items.map((item) => {
          const active = isActive(location.pathname, item.path);
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={onNavigate}
              className={`relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                active
                  ? "bg-primary/15 text-primary shadow-[inset_0_0_0_1px_hsl(var(--primary)/0.3)]"
                  : "text-muted-foreground hover:text-foreground hover:bg-card/60"
              }`}
            >
              {active && <span className="absolute left-0 top-1/2 -translate-y-1/2 h-6 w-1 rounded-r bg-primary" />}
              <item.icon className="w-[18px] h-[18px] shrink-0" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-border/40 p-3 shrink-0">
        <Link
          to="/dashboard/profile"
          onClick={onNavigate}
          className="flex items-center gap-3 p-2 rounded-xl hover:bg-card/60 transition-colors"
        >
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-secondary flex items-center justify-center overflow-hidden shrink-0">
            {user.avatar ? (
              <img src={user.avatar} alt={user.name} className="w-full h-full object-cover" />
            ) : (
              <User className="w-5 h-5 text-white" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-foreground truncate">{user.name}</p>
            <p className="text-xs text-muted-foreground truncate">{ROLE_LABELS[user.role as Role]}</p>
          </div>
        </Link>
        <Button
          variant="ghost"
          onClick={handleLogout}
          className="w-full justify-start text-muted-foreground hover:text-destructive mt-1"
        >
          <LogOut className="w-4 h-4 mr-2" />
          Выйти
        </Button>
      </div>
    </div>
  );

  // Tablet / zoomed laptop (768–1023px): a narrow rail with icons AND labels instead of hiding
  // the menu behind ☰ (UX audit: kids and parents did not find «Расписание» and «Магазин»).
  const Rail = () => (
    <div className="dense flex flex-col h-full">
      <Link to="/dashboard" className="flex items-center justify-center h-16 border-b border-border/40 shrink-0" aria-label={SITE.brand}>
        <LogoMark className="w-8 h-8" />
      </Link>
      <nav className="flex-1 overflow-y-auto px-1.5 py-3 space-y-1">
        {items.map((item) => {
          const active = isActive(location.pathname, item.path);
          return (
            <Link
              key={item.path}
              to={item.path}
              className={`flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-xs font-semibold text-center leading-tight transition-colors ${
                active ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-card/60"
              }`}
            >
              <item.icon className="w-5 h-5 shrink-0" />
              <span className="break-words hyphens-auto">{item.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-border/40 p-1.5 shrink-0 space-y-1">
        <Link
          to="/dashboard/profile"
          className="flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-card/60"
        >
          <User className="w-5 h-5" />
          Профиль
        </Link>
        <button
          onClick={handleLogout}
          className="w-full flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-xs font-semibold text-muted-foreground hover:text-destructive hover:bg-card/60"
        >
          <LogOut className="w-5 h-5" />
          Выйти
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex">
      {/* Background */}
      <div className="fixed inset-0 -z-10 bg-hero-gradient" />
      <TelegramPrompt />
      <FeedbackPrompt />
      <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none">
        <StarField count={60} still />
      </div>

      {/* Tablet rail */}
      <aside className="hidden md:flex lg:hidden w-[92px] shrink-0 flex-col glass-panel sticky top-0 h-screen">
        <Rail />
      </aside>

      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col glass-panel sticky top-0 h-screen">
        <Sidebar />
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 glass-panel h-full pb-[env(safe-area-inset-bottom)] animate-fade-in-left">
            {/* 40px target centred on the 64px logo row (top 12 + 20 = 32). */}
            <button
              className="absolute top-3 right-3 z-10 flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted/40 hover:text-foreground"
              onClick={() => setMobileOpen(false)}
              aria-label="Закрыть меню"
            >
              <X className="w-5 h-5" />
            </button>
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      {/* Main column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 flex items-center gap-3 px-4 md:px-6 border-b border-border/40 glass-panel">
          <button className="md:hidden text-foreground" onClick={() => setMobileOpen(true)} aria-label="Меню">
            <Menu className="w-6 h-6" />
          </button>
          {showBack && (
            <Button variant="ghost" size="sm" onClick={() => navigate(-1)} className="shrink-0">
              <ChevronLeft className="w-4 h-4 mr-1" />
              Назад
            </Button>
          )}
          <h1 className="font-display font-bold text-lg md:text-xl text-foreground truncate">{pageTitle}</h1>
          <div className="ml-auto">
            <NotificationBell />
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
};

export default DashboardLayout;
