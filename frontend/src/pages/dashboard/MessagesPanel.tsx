import { useEffect, useState } from "react";
import { SITE } from "@/lib/site";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import {
  fetchClientMessages,
  sendClientMessage,
  deleteClientMessage,
  fetchMessageDrafts,
  MESSAGE_CHANNEL_LABELS,
  type MessageDraft,
  type ClientMessage,
  type MessageChannel,
} from "@/api/clients";
import { MessageSquare, Send, Trash2, Loader2, Mail, Phone, Send as Tg, FileText } from "lucide-react";

const CHANNELS: MessageChannel[] = ["EMAIL", "TELEGRAM", "SMS", "CALL", "NOTE"];

const TEMPLATES: { label: string; subject: string; body: string }[] = [
  {
    label: "Приветствие",
    subject: `Добро пожаловать в ${SITE.brandAcc}!`,
    body: `Здравствуйте! Рады видеть {name} среди учеников ${SITE.brandGen}. Если будут вопросы по занятиям или оплате — пишите, всегда поможем 🚀`,
  },
  {
    label: "Напоминание о занятии",
    subject: "Напоминание о занятии",
    body: "Напоминаем, что у {name} скоро запланировано занятие. Подключайтесь к платформе заранее. До встречи!",
  },
  {
    label: "Оплата занятий",
    subject: "Оплата занятий",
    body: "Напоминаем об оплате следующего пакета занятий для {name}. Если уже оплатили — спасибо, просто проигнорируйте это сообщение.",
  },
  {
    label: "Пропуск занятия",
    subject: "Пропущенное занятие",
    body: "Сегодня {name} пропустил(а) занятие. Свяжитесь с нами, чтобы перенести его на удобное время.",
  },
];

const channelIcon = (c: MessageChannel) =>
  c === "EMAIL" ? Mail : c === "TELEGRAM" ? Tg : c === "CALL" || c === "SMS" ? Phone : FileText;

const fmt = (iso: string) => new Date(iso).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" });

const MessagesPanel = ({ clientId, clientName }: { clientId: string; clientName: string }) => {
  const { toast } = useToast();
  const [messages, setMessages] = useState<ClientMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [channel, setChannel] = useState<MessageChannel>("EMAIL");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [drafts, setDrafts] = useState<MessageDraft[]>([]);

  const load = () =>
    fetchClientMessages(clientId)
      .then(setMessages)
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
    fetchMessageDrafts(clientId).then(setDrafts).catch(() => setDrafts([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  const applyTemplate = (label: string) => {
    const draft = drafts.find((x) => x.label === label);
    if (draft) {
      // A draft is already personal: the manager only checks the tone.
      setSubject(draft.subject);
      setBody(draft.body);
      return;
    }
    const t = TEMPLATES.find((x) => x.label === label);
    if (!t) return;
    const fill = (s: string) => s.replace(/\{name\}/g, clientName.split(" ")[0] || clientName);
    setSubject(fill(t.subject));
    setBody(fill(t.body));
  };

  const send = async () => {
    if (!body.trim()) {
      toast({ title: "Введите текст сообщения", variant: "destructive" });
      return;
    }
    setSending(true);
    try {
      const res = await sendClientMessage(clientId, { channel, subject: subject || undefined, body });
      if (channel === "EMAIL") {
        toast({
          title: res.delivered ? "Письмо отправлено ✉️" : "Записано в журнал",
          description: res.delivered
            ? undefined
            : res.mailerConfigured
              ? "Не удалось отправить — проверьте адрес/SMTP."
              : "SMTP не настроен — сообщение сохранено в истории.",
        });
      } else if (channel === "TELEGRAM") {
        toast({
          title: res.delivered ? "Отправлено в Telegram" : "Записано в журнал",
          description: res.delivered ? undefined : "У клиента не подключён бот школы — сообщение сохранено в истории.",
        });
      } else {
        toast({ title: "Записано в журнал" });
      }
      setBody("");
      setSubject("");
      load();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSending(false);
    }
  };

  const remove = async (m: ClientMessage) => {
    try {
      await deleteClientMessage(m.id);
      load();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };

  return (
    <Card variant="glass">
      <CardContent className="p-5 space-y-4">
        <h3 className="flex items-center gap-2 font-display font-bold text-foreground">
          <MessageSquare className="w-4 h-4 text-primary" /> Сообщения и история
        </h3>

        {/* Compose */}
        <div className="rounded-xl border border-border/50 bg-card/40 p-3 space-y-2.5">
          <div className="grid sm:grid-cols-2 gap-2">
            <Select value={channel} onValueChange={(v) => setChannel(v as MessageChannel)}>
              <SelectTrigger className="h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CHANNELS.map((c) => (
                  <SelectItem key={c} value={c}>
                    {MESSAGE_CHANNEL_LABELS[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select onValueChange={applyTemplate}>
              <SelectTrigger className="h-9">
                <SelectValue placeholder="Шаблон…" />
              </SelectTrigger>
              <SelectContent>
                {drafts.map((t) => (
                  <SelectItem key={t.label} value={t.label}>
                    ✨ {t.label}
                  </SelectItem>
                ))}
                {TEMPLATES.map((t) => (
                  <SelectItem key={t.label} value={t.label}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {(channel === "EMAIL" || channel === "TELEGRAM") && (
            <Input placeholder={channel === "EMAIL" ? "Тема письма" : "Заголовок (необязательно)"} value={subject} onChange={(e) => setSubject(e.target.value)} className="h-9" />
          )}
          <Textarea
            rows={3}
            placeholder={channel === "CALL" || channel === "NOTE" ? "Что обсудили / заметка…" : "Текст сообщения…"}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-[12rem] flex-1 text-xs text-muted-foreground">
              {channel === "EMAIL"
                ? "Отправится на email ученика/родителя (если настроен SMTP), иначе сохранится в истории."
                : "Сохранится в журнале коммуникаций."}
            </span>
            <Button variant="cosmic" size="sm" onClick={send} disabled={sending}>
              <Send className="w-4 h-4 mr-1.5" />
              {sending ? "…" : channel === "EMAIL" ? "Отправить" : "Записать"}
            </Button>
          </div>
        </div>

        {/* History */}
        {loading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">История пуста.</p>
        ) : (
          <div className="space-y-2">
            {messages.map((m) => {
              const Icon = channelIcon(m.channel);
              return (
                <div key={m.id} className="group rounded-xl border border-border/50 bg-card/40 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm">
                      <Icon className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span className="font-medium text-foreground">{MESSAGE_CHANNEL_LABELS[m.channel]}</span>
                      {m.channel === "EMAIL" && (
                        <span className={`text-xs px-1.5 py-0.5 rounded-full ${m.delivered ? "bg-green-500/15 text-green-300" : "bg-muted/40 text-muted-foreground"}`}>
                          {m.delivered ? "доставлено" : "в журнале"}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-muted-foreground">{fmt(m.createdAt)}</span>
                      <button onClick={() => remove(m)} className="text-destructive opacity-0 group-hover:opacity-100 transition-opacity">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {m.subject && <div className="text-sm font-medium text-foreground mt-1">{m.subject}</div>}
                  <p className="text-sm text-muted-foreground mt-0.5 whitespace-pre-wrap">{m.body}</p>
                  {m.toAddress && <div className="text-xs text-muted-foreground mt-1">→ {m.toAddress}</div>}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default MessagesPanel;
