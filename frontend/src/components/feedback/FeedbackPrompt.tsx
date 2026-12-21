import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Check, Loader2, Star } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getApiErrorMessage } from "@/api";
import { fetchFeedbackPrompt, sendFeedback, snoozeFeedback, type FeedbackOption } from "@/api/platformFeedback";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";

/**
 * «Как вам платформа?» — every couple of months a student or a parent rates the cabinet, ticks
 * what is convenient and says what is not. The server decides when to ask (see
 * config/platformFeedback.ts); «Позже» or closing the window postpones it for a week.
 */
// Checked once per page load: the layout re-mounts on every cabinet page.
let checked = false;

const RATING_WORDS = ["", "Совсем неудобно", "Неудобно", "Нормально", "Удобно", "Очень удобно"];

const FeedbackPrompt = () => {
  const { user } = useAuth();
  const kid = user?.role === "student";
  const onProfile = useLocation().pathname.startsWith("/dashboard/profile");
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<FeedbackOption[]>([]);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [liked, setLiked] = useState<string[]>([]);
  const [pain, setPain] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!user || !["student", "parent"].includes(user.role) || checked || onProfile) return;
    checked = true;
    fetchFeedbackPrompt()
      .then((p) => {
        if (!p.show) return;
        setOptions(p.options);
        setOpen(true);
      })
      .catch(() => {});
  }, [user, onProfile]);

  const later = () => {
    setOpen(false);
    if (!done) void snoozeFeedback().catch(() => {});
  };

  const toggle = (key: string) =>
    setLiked((l) => (l.includes(key) ? l.filter((k) => k !== key) : [...l, key]));

  const submit = async () => {
    if (!rating) return;
    setSending(true);
    setError(null);
    try {
      await sendFeedback({ rating, liked, pain: pain.trim() || undefined });
      setDone(true);
    } catch (e) {
      setError(getApiErrorMessage(e));
    } finally {
      setSending(false);
    }
  };

  const shown = hover || rating;

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : later())}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        {done ? (
          <div className="py-6 text-center space-y-3">
            <span className="mx-auto w-14 h-14 rounded-full bg-primary/15 text-primary flex items-center justify-center">
              <Check className="w-7 h-7" />
            </span>
            <DialogTitle className="text-xl">Спасибо!</DialogTitle>
            <DialogDescription className="text-base">
              {kid
                ? "Мы читаем каждый ответ и делаем Космотворию удобнее."
                : "Мы читаем каждый ответ — это помогает делать платформу удобнее."}
            </DialogDescription>
            <Button onClick={() => setOpen(false)} className="mt-2 h-11 px-6">
              Закрыть
            </Button>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="text-xl">{kid ? "Как тебе Космотвория?" : "Удобно ли вам на платформе?"}</DialogTitle>
              <DialogDescription className="text-base">
                {kid
                  ? "Ответь на пару вопросов — займёт минуту. Ответ прочитает команда школы."
                  : "Пара вопросов на минуту. Ответ прочитает команда школы."}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-6 pt-1">
              <div>
                <p className="font-medium text-foreground mb-2">{kid ? "Насколько тебе удобно?" : "Насколько удобно?"}</p>
                <div className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-label={`${n} из 5 — ${RATING_WORDS[n]}`}
                      aria-pressed={rating === n}
                      onMouseEnter={() => setHover(n)}
                      onClick={() => setRating(n)}
                      className="p-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <Star
                        className={cn(
                          "w-9 h-9 transition-colors",
                          n <= shown ? "fill-amber-400 text-amber-400" : "text-muted-foreground/50",
                        )}
                      />
                    </button>
                  ))}
                  <span className="ml-3 text-muted-foreground">{shown ? RATING_WORDS[shown] : ""}</span>
                </div>
              </div>

              <div>
                <p className="font-medium text-foreground mb-2">Что удобно?</p>
                <div className="flex flex-wrap gap-2">
                  {options.map((o) => {
                    const on = liked.includes(o.key);
                    return (
                      <button
                        key={o.key}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(o.key)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 transition-colors",
                          on
                            ? "border-primary bg-primary/15 text-foreground"
                            : "border-border text-muted-foreground hover:text-foreground hover:border-foreground/30",
                        )}
                      >
                        {on && <Check className="w-4 h-4 text-primary" />}
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="feedback-pain" className="font-medium text-foreground block mb-2">
                  Что неудобно или чего не хватает?
                </label>
                <Textarea
                  id="feedback-pain"
                  value={pain}
                  onChange={(e) => setPain(e.target.value)}
                  maxLength={2000}
                  rows={4}
                  placeholder={kid ? "Например: не могу найти, где мои оценки" : "Например: хочу видеть расписание на месяц вперёд"}
                />
              </div>

              {error && <p className="text-destructive">{error}</p>}

              <div className="flex flex-wrap justify-end gap-3">
                <Button
                  variant="ghost"
                  onClick={later}
                  className="h-11 px-5 border border-border text-muted-foreground hover:text-foreground hover:bg-card/60"
                >
                  Позже
                </Button>
                <Button onClick={submit} disabled={!rating || sending} className="h-11 px-6">
                  {sending && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                  Отправить
                </Button>
              </div>
              {!rating && <p className="text-sm text-muted-foreground text-right -mt-3">Чтобы отправить, поставьте оценку звёздами</p>}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default FeedbackPrompt;
