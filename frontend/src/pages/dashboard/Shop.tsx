import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import EmptyState from "@/components/dashboard/EmptyState";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { getApiErrorMessage } from "@/api";
import {
  fetchShop,
  redeem,
  fetchMyRedemptions,
  REDEMPTION_LABELS,
  type ShopItem,
  type Redemption,
} from "@/api/shop";
import { Coins, Loader2, ShoppingBag, Check, Clock, X } from "lucide-react";
import { fetchPlanetSkins } from "@/api/projects";
import VoxelPlanet from "@/components/space/VoxelPlanet";
import { BACKDROP_STYLE, PLANET_SKIN_LABEL, skinKind } from "@/lib/planetSkins";

const Shop = () => {
  const { toast } = useToast();
  const { stats, refreshProfile } = useAuth();
  const [items, setItems] = useState<ShopItem[]>([]);
  const [mine, setMine] = useState<Redemption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [ownedSkins, setOwnedSkins] = useState<string[]>([]);
  const coins = stats?.coins ?? 0;

  const load = () =>
    Promise.all([fetchShop(), fetchMyRedemptions(), fetchPlanetSkins().catch(() => null)])
      .then(([i, m, sk]) => {
        setItems(i);
        setMine(m);
        setOwnedSkins(sk?.owned ?? []);
      })
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const buy = async (item: ShopItem) => {
    setBusy(item.id);
    try {
      const res = await redeem(item.id);
      toast(
        res.planetSkin
          ? skinKind(res.planetSkin) === "planet"
            ? { title: `Новый вид планеты: ${PLANET_SKIN_LABEL[res.planetSkin] ?? item.name}`, description: "Выбери его для проекта в «Моей системе» → «Планета»." }
            : {
                title: `Открыто: ${PLANET_SKIN_LABEL[res.planetSkin] ?? item.name}`,
                description: "Выбери в «Моей системе» → «Оформление системы».",
              }
          : { title: `Куплено: ${item.name} 🎉`, description: "Заявка отправлена — менеджер выдаст награду." },
      );
      await refreshProfile();
      load();
    } catch (e) {
      toast({ title: "Не удалось", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <DashboardLayout title="Магазин">
      <div className="max-w-5xl mx-auto space-y-6">
        <Card variant="glow">
          <CardContent className="p-5 flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-yellow-400 to-amber-500 flex items-center justify-center shadow-[var(--shadow-glow-sm)]">
              <Coins className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="font-display font-bold text-2xl text-foreground">{coins.toLocaleString("ru-RU")}</div>
              <div className="text-xs text-muted-foreground">твои монеты · трать на награды</div>
            </div>
          </CardContent>
        </Card>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : items.length === 0 ? (
          <EmptyState icon={ShoppingBag} title="Магазин пуст" description="Награды скоро появятся — копи монеты!" />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((item, i) => {
              const soldOut = item.stock != null && item.stock <= 0;
              const owned = !!item.planetSkin && ownedSkins.includes(item.planetSkin);
              const canBuy = coins >= item.cost && !soldOut && !owned;
              return (
                <motion.div key={item.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.05, 0.3) }}>
                  <Card variant="glass" className="h-full">
                    <CardContent className="p-5 flex flex-col h-full">
                      {item.planetSkin && skinKind(item.planetSkin) === "backdrop" ? (
                        <div className="mb-2 h-[72px] w-full rounded-xl border border-border/40 bg-card/60" style={BACKDROP_STYLE[item.planetSkin]} />
                      ) : item.planetSkin ? (
                        <VoxelPlanet
                          seed={skinKind(item.planetSkin) === "star" ? "star" : `shop-${item.planetSkin}`}
                          type={item.planetSkin}
                          size={72}
                          className="mb-2"
                        />
                      ) : (
                        <div className="text-4xl mb-2">{item.icon || "🎁"}</div>
                      )}
                      <h3 className="font-display font-bold text-foreground">{item.name}</h3>
                      {item.description && <p className="text-sm text-muted-foreground mt-1 flex-1">{item.description}</p>}
                      {item.stock != null && (
                        <p className="text-xs text-muted-foreground mt-2">
                          {soldOut ? "Закончилось" : `Осталось: ${item.stock}`}
                        </p>
                      )}
                      <div className="flex items-center justify-between gap-2 mt-3">
                        <span className="inline-flex items-center gap-1 font-display font-bold text-amber-400">
                          <Coins className="w-4 h-4" /> {item.cost}
                        </span>
                        <Button variant={canBuy ? "cosmic" : "outline"} size="sm" disabled={!canBuy || busy === item.id} onClick={() => buy(item)}>
                          {busy === item.id ? "…" : owned ? "Уже есть" : soldOut ? "Нет в наличии" : coins < item.cost ? "Мало монет" : "Купить"}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        )}

        {mine.length > 0 && (
          <div>
            <h2 className="font-display font-bold text-foreground mb-3">Мои покупки</h2>
            <div className="space-y-2">
              {mine.map((r) => (
                <Card key={r.id} variant="glass">
                  <CardContent className="p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-foreground truncate">{r.itemName}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.cost} монет · {new Date(r.createdAt).toLocaleDateString("ru-RU")}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full shrink-0 ${
                        r.status === "FULFILLED"
                          ? "bg-green-500/15 text-green-300"
                          : r.status === "CANCELLED"
                            ? "bg-rose-500/15 text-rose-300"
                            : "bg-amber-400/15 text-amber-300"
                      }`}
                    >
                      {r.status === "FULFILLED" ? <Check className="w-3 h-3" /> : r.status === "CANCELLED" ? <X className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                      {REDEMPTION_LABELS[r.status]}
                    </span>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default Shop;
