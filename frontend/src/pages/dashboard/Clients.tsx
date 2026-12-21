import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import PayBadge from "@/components/dashboard/PayBadge";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import EmptyState from "@/components/dashboard/EmptyState";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import { listClients, type ClientListItem } from "@/api/clients";
import { Contact, Loader2, Search, BookOpen, Coins, Phone, ChevronRight } from "lucide-react";

const initials = (n: string, s: string) => `${n[0] ?? ""}${s[0] ?? ""}`.toUpperCase() || "?";

const Clients = () => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [clients, setClients] = useState<ClientListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  // Debounced server-side search.
  useEffect(() => {
    setLoading(true);
    const t = setTimeout(() => {
      listClients(search.trim() || undefined)
        .then(setClients)
        .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  return (
    <DashboardLayout title="Клиенты">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-sm text-muted-foreground">
            Ученики платформы — карточка 360°: контакты, курсы, расписание, достижения.
          </p>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск по имени / телефону / логину…"
              className="pl-9"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : clients.length === 0 ? (
          <EmptyState
            icon={Contact}
            title="Клиентов пока нет"
            description="Клиенты появляются после конверсии заявки в воронке (раздел «Заявки»)."
          />
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            {clients.map((c, i) => (
              <motion.button
                key={c.id}
                type="button"
                onClick={() => navigate(`/dashboard/clients/${c.id}`)}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.04, 0.3) }}
                className="text-left"
              >
                <Card variant="glow" className="h-full cursor-pointer hover:border-primary/50">
                  <CardContent className="p-4 flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-hero-gradient flex items-center justify-center font-display font-bold text-white shrink-0">
                      {initials(c.name, c.surname)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-display font-bold text-foreground truncate">
                          {c.name} {c.surname}
                        </h3>
                        <span className="text-xs text-muted-foreground">@{c.login}</span>
                      </div>
                      <PayBadge pay={c.pay} />
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <BookOpen className="w-3.5 h-3.5" /> {c.courseCount} курс.
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Coins className="w-3.5 h-3.5 text-amber-400" /> {c.coins}
                        </span>
                        {c.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="w-3.5 h-3.5" /> {c.phone}
                          </span>
                        )}
                      </div>
                      {c.parents[0] && (
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                          Родитель: {c.parents[0].name} {c.parents[0].surname}
                        </p>
                      )}
                    </div>
                    <ChevronRight className="w-5 h-5 text-muted-foreground shrink-0" />
                  </CardContent>
                </Card>
              </motion.button>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default Clients;
