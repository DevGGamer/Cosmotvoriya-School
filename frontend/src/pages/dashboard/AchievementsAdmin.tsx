import { useEffect, useMemo, useState } from "react";
import { PLANET_SKIN_LABEL } from "@/lib/planetSkins";
import RewardPicker from "@/components/space/RewardPicker";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import api, { getApiErrorMessage } from "@/api";
import {
  fetchAchievementsAdmin,
  createAchievement,
  updateAchievement,
  deleteAchievement,
  grantAchievement,
  TRIGGER_LABELS,
  triggerSummary,
  type AdminAchievement,
  type AchievementTrigger,
} from "@/api/achievements";
import { Loader2, Plus, Trophy, Trash2, Coins, Users, Save, Gift } from "lucide-react";

interface Student {
  id: string;
  name: string;
  surname: string;
  role: string;
}

const blank = {
  name: "",
  description: "",
  icon: "🏅",
  triggerType: "LESSONS_COMPLETED" as AchievementTrigger,
  threshold: 1,
  coinsReward: 0,
  planetSkin: "" as string,
  active: true,
};

const EditDialog = ({
  existing,
  onSaved,
}: {
  existing?: AdminAchievement;
  onSaved: () => void;
}) => {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() =>
    existing
      ? {
          name: existing.name,
          description: existing.description ?? "",
          icon: existing.icon ?? "🏅",
          triggerType: existing.triggerType,
          threshold: existing.threshold,
          coinsReward: existing.coinsReward,
          planetSkin: existing.planetSkin ?? "",
          active: existing.active,
        }
      : blank,
  );

  const save = async () => {
    if (!form.name.trim()) {
      toast({ title: "Укажите название", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description,
        icon: form.icon,
        triggerType: form.triggerType,
        threshold: form.triggerType === "MANUAL" ? 1 : Number(form.threshold) || 1,
        coinsReward: Number(form.coinsReward) || 0,
        planetSkin: form.planetSkin || null,
        active: form.active,
      };
      if (existing) await updateAchievement(existing.id, payload);
      else await createAchievement(payload);
      toast({ title: existing ? "Достижение обновлено" : "Достижение создано" });
      setOpen(false);
      onSaved();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {existing ? (
          <Button variant="ghost" size="sm">
            Изменить
          </Button>
        ) : (
          <Button variant="cosmic" className="w-full sm:w-auto">
            <Plus className="w-4 h-4 mr-2" /> Создать достижение
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{existing ? "Достижение" : "Новое достижение"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex gap-3">
            <div className="space-y-1.5 w-24">
              <label className="text-sm font-medium">Иконка</label>
              <Input
                value={form.icon}
                onChange={(e) => setForm({ ...form, icon: e.target.value })}
                className="text-center text-2xl"
                maxLength={4}
              />
            </div>
            <div className="space-y-1.5 flex-1">
              <label className="text-sm font-medium">Название</label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Описание</label>
            <Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">За какое действие выдаётся</label>
            <Select value={form.triggerType} onValueChange={(v) => setForm({ ...form, triggerType: v as AchievementTrigger })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(TRIGGER_LABELS) as AchievementTrigger[]).map((t) => (
                  <SelectItem key={t} value={t}>
                    {TRIGGER_LABELS[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {form.triggerType !== "MANUAL" && (
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Сколько (порог)</label>
                <Input
                  type="number"
                  min={1}
                  value={form.threshold}
                  onChange={(e) => setForm({ ...form, threshold: Number(e.target.value) })}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Бонус-монеты</label>
              <Input
                type="number"
                min={0}
                value={form.coinsReward}
                onChange={(e) => setForm({ ...form, coinsReward: Number(e.target.value) })}
              />
            </div>
          </div>
          <div className="min-w-0 space-y-1.5">
            <label className="text-sm font-medium">Награда: вид планеты, звезда или фон</label>
            <RewardPicker value={form.planetSkin ?? ""} onChange={(v) => setForm({ ...form, planetSkin: v })} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
              className="w-4 h-4 accent-primary"
            />
            Активно (выдаётся ученикам)
          </label>
          {form.triggerType !== "MANUAL" && (
            <p className="text-xs text-muted-foreground">
              Превью: «{form.name || "Достижение"}» — {triggerSummary(form.triggerType, Number(form.threshold) || 1)}
            </p>
          )}
          <Button variant="cosmic" onClick={save} disabled={saving} className="w-full">
            <Save className="w-4 h-4 mr-2" />
            {saving ? "Сохраняем…" : "Сохранить"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

const GrantDialog = ({
  achievement,
  students,
  onDone,
}: {
  achievement: AdminAchievement;
  students: Student[];
  onDone: () => void;
}) => {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState("");
  const [saving, setSaving] = useState(false);

  const grant = async () => {
    if (!userId) return;
    setSaving(true);
    try {
      const res = await grantAchievement(achievement.id, userId);
      toast({ title: res.already ? "Уже выдано этому ученику" : "Достижение выдано" });
      setOpen(false);
      setUserId("");
      onDone();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <Gift className="w-4 h-4 mr-1" /> Выдать
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Выдать «{achievement.name}»</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Select value={userId} onValueChange={setUserId}>
            <SelectTrigger>
              <SelectValue placeholder="Выберите ученика" />
            </SelectTrigger>
            <SelectContent>
              {students.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name} {s.surname}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="cosmic" className="w-full" onClick={grant} disabled={saving || !userId}>
            {saving ? "…" : "Выдать ученику"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

const AchievementsAdmin = () => {
  const { toast } = useToast();
  const [items, setItems] = useState<AdminAchievement[]>([]);
  const [users, setUsers] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () =>
    Promise.all([fetchAchievementsAdmin(), api.get<Student[]>("/api/users").then((r) => r.data)])
      .then(([a, u]) => {
        setItems(a);
        setUsers(u.filter((x) => x.role === "student"));
      })
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const remove = async (a: AdminAchievement) => {
    if (!window.confirm(`Удалить «${a.name}»? Выдачи у учеников тоже пропадут.`)) return;
    try {
      await deleteAchievement(a.id);
      toast({ title: "Удалено" });
      load();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };

  const toggleActive = async (a: AdminAchievement) => {
    try {
      await updateAchievement(a.id, { active: !a.active });
      load();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };

  const sorted = useMemo(() => items, [items]);

  return (
    <DashboardLayout title="Достижения">
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <p className="text-sm text-muted-foreground sm:flex-1">
            Достижения выдаются автоматически по действию ученика — выберите триггер и порог.
          </p>
          <EditDialog onSaved={load} />
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : sorted.length === 0 ? (
          <Card variant="glass">
            <CardContent className="py-12 text-center text-muted-foreground">
              <Trophy className="w-12 h-12 mx-auto mb-3 opacity-30" />
              Достижений пока нет.
            </CardContent>
          </Card>
        ) : (
          sorted.map((a) => (
            <Card key={a.id} variant="glass" className={a.active ? "" : "opacity-60"}>
              {/* Phones: the actions get their own row under the text, which otherwise was
                  squeezed to a word per line. */}
              <CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary/30 to-secondary/30 flex items-center justify-center text-2xl shrink-0">
                    {a.icon || "🏅"}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-foreground">{a.name}</span>
                      {!a.active && <Badge variant="secondary">скрыто</Badge>}
                    </div>
                    {a.description && <p className="text-sm text-muted-foreground truncate">{a.description}</p>}
                    <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                      <span className="text-primary font-medium">{triggerSummary(a.triggerType, a.threshold)}</span>
                      {a.coinsReward > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <Coins className="w-3 h-3 text-yellow-400" />+{a.coinsReward}
                        </span>
                      )}
                      {a.planetSkin && <span>🪐 {PLANET_SKIN_LABEL[a.planetSkin] ?? a.planetSkin}</span>}
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3" />
                        {a.earnedCount}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="-mx-1 flex items-center gap-1 border-t border-border/40 pt-2 sm:mx-0 sm:shrink-0 sm:border-0 sm:pt-0">
                  <Button variant="ghost" size="sm" onClick={() => toggleActive(a)}>
                    {a.active ? "Скрыть" : "Вкл."}
                  </Button>
                  <GrantDialog achievement={a} students={users} onDone={load} />
                  <EditDialog existing={a} onSaved={load} />
                  <Button variant="ghost" size="icon" className="ml-auto text-destructive sm:ml-0" onClick={() => remove(a)} aria-label="Удалить">
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </DashboardLayout>
  );
};

export default AchievementsAdmin;
