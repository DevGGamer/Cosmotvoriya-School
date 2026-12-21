import { useEffect, useState } from "react";
import { MessageSquareHeart, Star } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import { fetchMyReviews, submitReview, type MyReview } from "@/api/showcase";

const STATUS: Record<string, string> = {
  PENDING: "на проверке",
  APPROVED: "опубликован на сайте",
  REJECTED: "не опубликован",
};

/** Parent: a review of the school; it goes on the site only after a manager approves it. */
const ChildReviewCard = ({ childId, childName }: { childId: string; childName: string }) => {
  const { toast } = useToast();
  const [mine, setMine] = useState<MyReview[]>([]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [author, setAuthor] = useState("");
  const [rating, setRating] = useState(0);
  const [sending, setSending] = useState(false);

  const load = () => fetchMyReviews(childId).then(setMine).catch(() => {});
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childId]);

  const pending = mine.some((r) => r.status === "PENDING");

  const send = async () => {
    setSending(true);
    try {
      await submitReview(childId, { text: text.trim(), authorName: author.trim(), rating: rating || undefined });
      toast({ title: "Спасибо за отзыв!", description: "После проверки он появится на сайте школы." });
      setOpen(false);
      setText("");
      load();
    } catch (e) {
      toast({ title: "Не получилось", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSending(false);
    }
  };

  return (
    <Card variant="glass">
      <CardContent className="space-y-3 p-5">
        <h3 className="flex items-center gap-2 font-display font-bold text-foreground">
          <MessageSquareHeart className="h-4 w-4 text-primary" /> Отзыв о школе
        </h3>
        {mine.map((r) => (
          <div key={r.id} className="rounded-xl border border-border/50 bg-card/40 p-3 text-sm">
            <p className="line-clamp-3 text-foreground">«{r.text}»</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {r.authorName} · {STATUS[r.status] ?? r.status}
            </p>
          </div>
        ))}
        {!open ? (
          <div className="flex flex-wrap items-center gap-3">
            {/* min width: on phones the button drops below instead of squeezing the text. */}
            <p className="min-w-[14rem] flex-1 text-sm text-muted-foreground">
              Расскажите, как {childName} учится, — отзыв поможет другим родителям выбрать школу.
            </p>
            <Button variant="outline" size="sm" disabled={pending} onClick={() => setOpen(true)}>
              {pending ? "Отзыв на проверке" : "Оставить отзыв"}
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex gap-1" role="radiogroup" aria-label="Оценка">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" aria-label={`${n} из 5`} onClick={() => setRating(n === rating ? 0 : n)}>
                  <Star className={`h-6 w-6 ${n <= rating ? "fill-primary text-primary" : "text-muted-foreground/50"}`} />
                </button>
              ))}
            </div>
            <Textarea rows={4} placeholder="Что нравится, что получилось у ребёнка…" value={text} onChange={(e) => setText(e.target.value)} />
            <Input placeholder={`Как подписать: например, «Ольга, мама ${childName}»`} value={author} onChange={(e) => setAuthor(e.target.value)} />
            <p className="text-xs text-muted-foreground">На сайте будет только текст, оценка и подпись. Публикуем после проверки менеджером.</p>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
                Отмена
              </Button>
              <Button variant="cosmic" size="sm" className="flex-1" disabled={sending || text.trim().length < 20 || author.trim().length < 2} onClick={send}>
                {sending ? "Отправляем…" : "Отправить отзыв"}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default ChildReviewCard;
