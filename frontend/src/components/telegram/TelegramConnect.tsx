import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import {
  connectTelegram,
  disconnectTelegram,
  fetchTelegram,
  setTelegramTopics,
  type TelegramStatus,
} from "@/api/telegram";
import TelegramIcon from "./TelegramIcon";

interface Props {
  status: TelegramStatus;
  onChange: (s: TelegramStatus) => void;
  /** Compact = inside the first-open dialog (no disconnect button). */
  compact?: boolean;
  /** Extra button next to «Подключить» (the dialog's «Позже»). */
  secondary?: ReactNode;
}

/**
 * Pick what the bot may send, then «Подключить» opens t.me/<bot>?start=<code>; the page polls
 * until the bot reports the chat linked. When connected, the same checkboxes save at once.
 */
const TelegramConnect = ({ status, onChange, compact, secondary }: Props) => {
  const { toast } = useToast();
  const [topics, setTopics] = useState<string[]>(
    status.connected ? status.topics : status.available.map((t) => t.key),
  );
  const [waiting, setWaiting] = useState(false);
  const [busy, setBusy] = useState(false);
  const poll = useRef<number>();

  useEffect(() => () => window.clearInterval(poll.current), []);

  const toggle = async (key: string) => {
    const next = topics.includes(key) ? topics.filter((t) => t !== key) : [...topics, key];
    setTopics(next);
    if (status.connected) {
      try {
        await setTelegramTopics(next);
        onChange({ ...status, topics: next });
      } catch (e) {
        toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
      }
    }
  };

  const connect = async () => {
    setBusy(true);
    // Open the tab synchronously (popup blockers), then point it at the bot link.
    const tab = window.open("about:blank", "_blank");
    try {
      const { url } = await connectTelegram(topics);
      if (tab) tab.location.href = url;
      else window.location.href = url;
      setWaiting(true);
      const started = Date.now();
      window.clearInterval(poll.current);
      poll.current = window.setInterval(async () => {
        const s = await fetchTelegram().catch(() => null);
        if (s?.connected) {
          window.clearInterval(poll.current);
          setWaiting(false);
          onChange(s);
          toast({ title: "Telegram подключён", description: "Бот будет присылать выбранные уведомления." });
        } else if (Date.now() - started > 15 * 60_000) {
          window.clearInterval(poll.current);
          setWaiting(false);
        }
      }, 3000);
    } catch (e) {
      tab?.close();
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (!window.confirm("Отключить Telegram-бота? Уведомления перестанут приходить.")) return;
    try {
      await disconnectTelegram();
      onChange({ ...status, connected: false, username: null, topics: [] });
      setTopics(status.available.map((t) => t.key));
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };

  return (
    <div className="space-y-4">
      {status.connected && (
        <p className="flex items-center gap-2 text-base text-emerald-300">
          <Check className="w-5 h-5" /> Подключено{status.username ? ` · @${status.username}` : ""}
        </p>
      )}
      <div className="space-y-2">
        <p className="text-sm font-semibold text-foreground">{status.connected ? "Что присылать" : "Что бот будет присылать"}</p>
        {status.available.map((t) => (
          <label key={t.key} className="flex items-center gap-3 rounded-lg border border-border/50 bg-card/40 px-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={topics.includes(t.key)}
              onChange={() => toggle(t.key)}
              className="w-4 h-4 accent-primary"
            />
            <span className="text-base text-foreground">{t.label}</span>
          </label>
        ))}
        <p className="text-sm text-muted-foreground">
          В боте всегда доступны ближайшие занятия и данные для входа: если забыли пароль, бот пришлёт новый.
          {status.botUsername && (
            <>
              {" "}
              Бот —{" "}
              <a href={`https://t.me/${status.botUsername}`} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                @{status.botUsername}
              </a>
              .
            </>
          )}
        </p>
      </div>
      {!status.connected ? (
        <div className="space-y-3">
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {secondary}
            <Button
              onClick={connect}
              disabled={busy}
              className="h-11 px-5 bg-[#2aabee] text-white font-semibold hover:bg-[#229ed9] shadow-none"
            >
              {busy ? <Loader2 className="w-5 h-5 animate-spin mr-2" /> : <TelegramIcon className="w-5 h-5 mr-2" />}
              Подключить Telegram
            </Button>
          </div>
          {waiting && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> Откроется Telegram — нажмите там «Запустить». Ждём подтверждения…
            </p>
          )}
        </div>
      ) : (
        !compact && (
          <Button variant="outline" size="sm" onClick={disconnect}>
            Отключить бота
          </Button>
        )
      )}
    </div>
  );
};

export default TelegramConnect;
