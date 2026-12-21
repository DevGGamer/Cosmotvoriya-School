import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  fetchClientBilling,
  addClientPackage,
  deleteClientPackage,
  addClientPayment,
  deleteClientPayment,
  addClientAttendance,
  deleteClientAttendance,
  PAYMENT_METHOD_LABELS,
  ATTENDANCE_LABELS,
  type ClientBilling,
  type PaymentMethod,
  type AttendanceStatus,
} from "@/api/clients";
import {
  Loader2,
  Plus,
  Trash2,
  Wallet,
  Package,
  CheckCircle2,
  XCircle,
  Banknote,
  CalendarCheck,
  Ticket,
} from "lucide-react";

const money = (n: number) => `${n.toLocaleString("ru-RU")} ₽`;
const fmtDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("ru-RU");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const METHODS: PaymentMethod[] = ["CASH", "CARD", "TRANSFER", "ONLINE", "OTHER"];
const STATUSES: AttendanceStatus[] = ["ATTENDED", "MISSED", "CANCELLED"];

const SummaryChip = ({ icon: Icon, label, value, tint }: { icon: typeof Wallet; label: string; value: string | number; tint: string }) => (
  <div className="flex items-center gap-2 rounded-xl border border-border/50 bg-card/40 px-3 py-2">
    <Icon className={`w-4 h-4 ${tint}`} />
    <div>
      <div className="font-display font-bold leading-none text-foreground">{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  </div>
);

const BillingPanel = ({ clientId, courses }: { clientId: string; courses: { id: string; title: string }[] }) => {
  const { toast } = useToast();
  const [data, setData] = useState<ClientBilling | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () =>
    fetchClientBilling(clientId)
      .then(setData)
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  // ── Add-form state ──
  const [pkgOpen, setPkgOpen] = useState(false);
  const [pkgCourse, setPkgCourse] = useState("");
  const [pkgTotal, setPkgTotal] = useState("8");
  const [pkgPrice, setPkgPrice] = useState("");
  const [pkgMethod, setPkgMethod] = useState<PaymentMethod>("CASH");

  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("CASH");
  const [payPurpose, setPayPurpose] = useState("");

  const [attOpen, setAttOpen] = useState(false);
  const [attDate, setAttDate] = useState(today());
  const [attStatus, setAttStatus] = useState<AttendanceStatus>("ATTENDED");
  const [attCourse, setAttCourse] = useState("");

  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    try {
      await fn();
      after?.();
      await load();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const savePackage = () => {
    const total = parseInt(pkgTotal, 10);
    if (!total || total < 1) return toast({ title: "Укажите кол-во занятий", variant: "destructive" });
    run(
      () =>
        addClientPackage(clientId, {
          courseId: pkgCourse || undefined,
          totalLessons: total,
          pricePaid: pkgPrice ? parseInt(pkgPrice, 10) : 0,
          method: pkgMethod,
        }),
      () => {
        setPkgOpen(false);
        setPkgCourse("");
        setPkgTotal("8");
        setPkgPrice("");
      },
    );
  };

  const savePayment = () => {
    const amount = parseInt(payAmount, 10);
    if (!amount || amount < 1) return toast({ title: "Укажите сумму", variant: "destructive" });
    run(
      () => addClientPayment(clientId, { amount, method: payMethod, purpose: payPurpose || undefined }),
      () => {
        setPayOpen(false);
        setPayAmount("");
        setPayPurpose("");
      },
    );
  };

  const saveAttendance = () => {
    if (!attDate) return toast({ title: "Укажите дату", variant: "destructive" });
    run(
      () => addClientAttendance(clientId, { date: attDate, status: attStatus, courseId: attCourse || undefined }),
      () => {
        setAttOpen(false);
        setAttCourse("");
      },
    );
  };

  if (loading) {
    return (
      <Card variant="glass">
        <CardContent className="flex justify-center py-10">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </CardContent>
      </Card>
    );
  }
  if (!data) return null;

  const MethodSelect = ({ value, onChange }: { value: PaymentMethod; onChange: (v: PaymentMethod) => void }) => (
    <Select value={value} onValueChange={(v) => onChange(v as PaymentMethod)}>
      <SelectTrigger className="h-9">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {METHODS.map((m) => (
          <SelectItem key={m} value={m}>
            {PAYMENT_METHOD_LABELS[m]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  const CourseSelect = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-9">
        <SelectValue placeholder="Курс (опц.)" />
      </SelectTrigger>
      <SelectContent>
        {courses.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.title}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <Card variant="glass">
      <CardContent className="p-5 space-y-5">
        <h3 className="flex items-center gap-2 font-display font-bold text-foreground">
          <Wallet className="w-4 h-4 text-primary" /> Платежи и занятия
        </h3>

        {/* Summary */}
        <div className="flex flex-wrap gap-2">
          <SummaryChip icon={Banknote} label="оплачено всего" value={money(data.summary.totalPaid)} tint="text-emerald-400" />
          <SummaryChip icon={Ticket} label="осталось занятий" value={data.summary.lessonsRemaining} tint="text-primary" />
          <SummaryChip icon={CheckCircle2} label="проведено" value={data.summary.attended} tint="text-green-400" />
          <SummaryChip icon={XCircle} label="пропусков" value={data.summary.missed} tint="text-rose-400" />
        </div>

        <div className="grid lg:grid-cols-3 gap-4">
          {/* Packages */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Package className="w-4 h-4 text-primary" /> Пакеты
              </span>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setPkgOpen((v) => !v)}>
                <Plus className="w-4 h-4" />
              </Button>
            </div>
            {pkgOpen && (
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-2.5 space-y-2">
                <CourseSelect value={pkgCourse} onChange={setPkgCourse} />
                <div className="grid grid-cols-2 gap-2">
                  <Input type="number" min={1} placeholder="Занятий" value={pkgTotal} onChange={(e) => setPkgTotal(e.target.value)} className="h-9" />
                  <Input type="number" min={0} placeholder="Сумма ₽" value={pkgPrice} onChange={(e) => setPkgPrice(e.target.value)} className="h-9" />
                </div>
                <MethodSelect value={pkgMethod} onChange={setPkgMethod} />
                <Button variant="cosmic" size="sm" className="w-full" onClick={savePackage} disabled={busy}>
                  Добавить пакет
                </Button>
              </div>
            )}
            {data.packages.length === 0 ? (
              <p className="text-xs text-muted-foreground">Пакетов нет.</p>
            ) : (
              data.packages.map((p) => (
                <div key={p.id} className="group rounded-lg border border-border/50 bg-card/40 p-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">
                      {p.remaining}/{p.totalLessons} осталось
                    </span>
                    <button
                      onClick={() => run(() => deleteClientPackage(p.id))}
                      className="text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {p.courseTitle || "Без курса"}
                    {p.pricePaid > 0 ? ` · ${money(p.pricePaid)}` : ""}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Payments */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Banknote className="w-4 h-4 text-emerald-400" /> Платежи
              </span>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setPayOpen((v) => !v)}>
                <Plus className="w-4 h-4" />
              </Button>
            </div>
            {payOpen && (
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-2.5 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Input type="number" min={1} placeholder="Сумма ₽" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="h-9" />
                  <MethodSelect value={payMethod} onChange={setPayMethod} />
                </div>
                <Input placeholder="Назначение (опц.)" value={payPurpose} onChange={(e) => setPayPurpose(e.target.value)} className="h-9" />
                <Button variant="cosmic" size="sm" className="w-full" onClick={savePayment} disabled={busy}>
                  Записать платёж
                </Button>
              </div>
            )}
            {data.payments.length === 0 ? (
              <p className="text-xs text-muted-foreground">Платежей нет.</p>
            ) : (
              data.payments.map((p) => (
                <div key={p.id} className="group rounded-lg border border-border/50 bg-card/40 p-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-emerald-400">{money(p.amount)}</span>
                    <button
                      onClick={() => run(() => deleteClientPayment(p.id))}
                      className="text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {PAYMENT_METHOD_LABELS[p.method]}
                    {p.purpose ? ` · ${p.purpose}` : ""} · {fmtDate(p.createdAt.slice(0, 10))}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Attendance */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <CalendarCheck className="w-4 h-4 text-blue-400" /> Посещаемость
              </span>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setAttOpen((v) => !v)}>
                <Plus className="w-4 h-4" />
              </Button>
            </div>
            {attOpen && (
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-2.5 space-y-2">
                <Input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className="h-9" />
                <Select value={attStatus} onValueChange={(v) => setAttStatus(v as AttendanceStatus)}>
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {ATTENDANCE_LABELS[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <CourseSelect value={attCourse} onChange={setAttCourse} />
                <Button variant="cosmic" size="sm" className="w-full" onClick={saveAttendance} disabled={busy}>
                  Отметить
                </Button>
                {attStatus === "ATTENDED" && (
                  <p className="text-xs text-muted-foreground">Спишется 1 занятие из активного пакета.</p>
                )}
              </div>
            )}
            {data.attendance.length === 0 ? (
              <p className="text-xs text-muted-foreground">Записей нет.</p>
            ) : (
              data.attendance.map((a) => (
                <div key={a.id} className="group rounded-lg border border-border/50 bg-card/40 p-2.5 text-sm flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {a.status === "ATTENDED" ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-green-400 shrink-0" />
                      ) : a.status === "MISSED" ? (
                        <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      )}
                      <span className="text-foreground">{fmtDate(a.date)}</span>
                    </div>
                    <div className="text-xs text-muted-foreground truncate">
                      {ATTENDANCE_LABELS[a.status]}
                      {a.courseTitle ? ` · ${a.courseTitle}` : ""}
                    </div>
                  </div>
                  <button
                    onClick={() => run(() => deleteClientAttendance(a.id))}
                    className="text-destructive opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default BillingPanel;
