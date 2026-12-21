import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { fetchTelegram, telegramPrompted, type TelegramStatus } from "@/api/telegram";
import { useAuth } from "@/contexts/AuthContext";
import TelegramConnect from "./TelegramConnect";
import TelegramIcon from "./TelegramIcon";

/**
 * First visit of a parent or a student: offer the school bot once. «Позже» remembers the answer
 * on the server; the same settings live in Профиль → Telegram.
 */
// Checked once per page load: the layout re-mounts on every cabinet page.
let checked = false;

const TelegramPrompt = () => {
  const { user } = useAuth();
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [open, setOpen] = useState(false);
  // The profile has the same settings in place — no popup on top of them.
  const onProfile = useLocation().pathname.startsWith("/dashboard/profile");

  useEffect(() => {
    if (!user || !["parent", "student", "teacher"].includes(user.role) || checked || onProfile) return;
    checked = true;
    fetchTelegram()
      .then((s) => {
        setStatus(s);
        if (s.shouldPrompt) setOpen(true);
      })
      .catch(() => {});
  }, [user, onProfile]);

  if (!status) return null;

  const later = () => {
    setOpen(false);
    void telegramPrompted().catch(() => {});
  };

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : later())}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TelegramIcon className="w-6 h-6 text-[#2aabee]" /> Уведомления в Telegram
          </DialogTitle>
          <DialogDescription className="text-base">
            {user?.role === "teacher"
              ? "Бот напомнит о занятии за 15 минут, сообщит о новых учениках, пробных и переносах, о работах на проверку. Выберите, что присылать. Подключить можно и позже — в профиле."
              : user?.role === "parent"
              ? "Бот школы напомнит о занятиях, расскажет об оценках и пришлёт отчёт о неделе. Выберите, что присылать. Подключить можно и позже — в профиле."
              : "Бот напомнит о занятии и скажет, когда проверят домашку. Выбери, что присылать. Подключить можно и позже — в профиле."}
          </DialogDescription>
        </DialogHeader>
        <TelegramConnect
          status={status}
          compact
          secondary={
            <Button variant="ghost" onClick={later} className="h-11 px-5 border border-border text-muted-foreground hover:text-foreground hover:bg-card/60">
              Позже
            </Button>
          }
          onChange={(s) => {
            setStatus(s);
            if (s.connected) setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
};

export default TelegramPrompt;
