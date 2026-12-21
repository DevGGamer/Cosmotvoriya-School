import { useEffect, useState } from "react";
import RewardPicker, { RewardPreview } from "@/components/space/RewardPicker";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import {
  fetchShopItemsAdmin,
  fetchRedemptionsAdmin,
  createShopItem,
  updateShopItem,
  deleteShopItem,
  setRedemptionStatus,
  REDEMPTION_LABELS,
  type ShopItemAdmin,
  type RedemptionAdmin,
} from "@/api/shop";
import { Loader2, Plus, Pencil, Trash2, Coins, Check, X } from "lucide-react";

const empty = { name: "", description: "", icon: "", cost: "50", stock: "", active: true, order: "0", planetSkin: "" };

const ShopAdmin = () => {
  const { toast } = useToast();
  const [items, setItems] = useState<ShopItemAdmin[]>([]);
  const [reds, setReds] = useState<RedemptionAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);

  const load = () =>
    Promise.all([fetchShopItemsAdmin(), fetchRedemptionsAdmin()])
      .then(([i, r]) => {
        setItems(i);
        setReds(r);
      })
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openNew = () => {
    setEditId(null);
    setForm(empty);
    setOpen(true);
  };
  const openEdit = (it: ShopItemAdmin) => {
    setEditId(it.id);
    setForm({
      name: it.name,
      description: it.description ?? "",
      icon: it.icon ?? "",
      cost: String(it.cost),
      stock: it.stock == null ? "" : String(it.stock),
      active: it.active,
      order: String(it.order),
      planetSkin: it.planetSkin ?? "",
    });
    setOpen(true);
  };
  const save = async () => {
    if (!form.name.trim() || !Number(form.cost)) {
      toast({ title: "Укажите название и цену", variant: "destructive" });
      return;
    }
    const payload = {
      name: form.name.trim(),
      description: form.description,
      icon: form.icon,
      cost: Number(form.cost),
      stock: form.stock === "" ? null : Number(form.stock),
      active: form.active,
      order: Number(form.order) || 0,
      planetSkin: form.planetSkin || null,
    };
    setSaving(true);
    try {
      if (editId) await updateShopItem(editId, payload);
      else await createShopItem(payload);
      toast({ title: "Сохранено" });
      setOpen(false);
      load();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };
  const del = async (it: ShopItemAdmin) => {
    if (!window.confirm(`Удалить «${it.name}»?`)) return;
    try {
      await deleteShopItem(it.id);
      load();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };
  const status = async (r: RedemptionAdmin, s: "FULFILLED" | "CANCELLED") => {
    try {
      await setRedemptionStatus(r.id, s);
      toast({ title: s === "FULFILLED" ? "Отмечено выданным" : "Отменено, монеты возвращены" });
      load();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };

  return (
    <DashboardLayout title="Магазин — управление">
      <div className="max-w-4xl mx-auto space-y-6">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : (
          <>
            {/* Items */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-foreground">Товары ({items.length})</h2>
                <Button variant="cosmic" size="sm" onClick={openNew}>
                  <Plus className="w-4 h-4 mr-1.5" /> Добавить
                </Button>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                {items.map((it) => (
                  <Card key={it.id} variant="glass">
                    <CardContent className="p-3 flex items-start gap-3">
                      <div className="grid h-10 w-14 shrink-0 place-items-center text-2xl">{it.planetSkin ? <RewardPreview skin={it.planetSkin} size={36} /> : it.icon || "🎁"}</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-foreground truncate">{it.name}</span>
                          {!it.active && <span className="text-xs px-1.5 rounded-full bg-muted/40 text-muted-foreground">скрыт</span>}
                        </div>
                        <div className="text-xs text-muted-foreground flex flex-wrap gap-x-3">
                          <span className="inline-flex items-center gap-1 text-amber-400"><Coins className="w-3 h-3" />{it.cost}</span>
                          <span>{it.stock == null ? "∞" : `ост. ${it.stock}`}</span>
                          <span>куплено: {it.redeemedCount}</span>
                        </div>
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <button onClick={() => openEdit(it)} className="text-muted-foreground hover:text-primary p-1"><Pencil className="w-3.5 h-3.5" /></button>
                        <button onClick={() => del(it)} className="text-muted-foreground hover:text-destructive p-1"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>

            {/* Redemptions */}
            <div className="space-y-3">
              <h2 className="font-display font-bold text-foreground">Покупки ({reds.length})</h2>
              {reds.length === 0 ? (
                <p className="text-sm text-muted-foreground">Покупок пока нет.</p>
              ) : (
                <div className="space-y-2">
                  {reds.map((r) => (
                    <Card key={r.id} variant="glass">
                      <CardContent className="p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-foreground truncate">{r.itemName}</div>
                          <div className="text-xs text-muted-foreground">
                            {r.user.name} {r.user.surname} · {r.cost} монет · {new Date(r.createdAt).toLocaleDateString("ru-RU")}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full ${
                              r.status === "FULFILLED"
                                ? "bg-green-500/15 text-green-300"
                                : r.status === "CANCELLED"
                                  ? "bg-rose-500/15 text-rose-300"
                                  : "bg-amber-400/15 text-amber-300"
                            }`}
                          >
                            {REDEMPTION_LABELS[r.status]}
                          </span>
                          {r.status === "PENDING" && (
                            <>
                              <button onClick={() => status(r, "FULFILLED")} className="text-green-400 hover:bg-green-500/10 p-1 rounded" title="Выдано">
                                <Check className="w-4 h-4" />
                              </button>
                              <button onClick={() => status(r, "CANCELLED")} className="text-rose-400 hover:bg-rose-500/10 p-1 rounded" title="Отменить (вернуть монеты)">
                                <X className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* Item editor */}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editId ? "Редактировать товар" : "Новый товар"}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="grid grid-cols-[3rem_1fr] gap-2">
                <Input placeholder="🎁" value={form.icon} onChange={(e) => setForm((f) => ({ ...f, icon: e.target.value }))} className="text-center" />
                <Input placeholder="Название" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              </div>
              <Textarea rows={2} placeholder="Описание" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
              <div>
                <label className="mb-1.5 block text-xs text-muted-foreground">Вид планеты, звезда или фон системы — откроется сразу после покупки</label>
                <RewardPicker value={form.planetSkin ?? ""} onChange={(v) => setForm((f) => ({ ...f, planetSkin: v }))} />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs text-muted-foreground">Цена (монеты)</label>
                  <Input type="number" min={1} value={form.cost} onChange={(e) => setForm((f) => ({ ...f, cost: e.target.value }))} />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground">Остаток (пусто=∞)</label>
                  <Input type="number" min={0} value={form.stock} onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))} />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground">Порядок</label>
                  <Input type="number" value={form.order} onChange={(e) => setForm((f) => ({ ...f, order: e.target.value }))} />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} className="w-4 h-4 accent-primary" />
                Показывать в магазине
              </label>
              <Button variant="cosmic" className="w-full" onClick={save} disabled={saving}>
                {saving ? "Сохраняем…" : "Сохранить"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
};

export default ShopAdmin;
