import { useState } from "react";
import { Loader2, Save, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import { setSystemStyle, type PlanetSkinsInfo, type SystemStyle } from "@/api/projects";
import { BACKDROPS, BACKDROP_STYLE, STAR_STYLES } from "@/lib/planetSkins";
import VoxelPlanet from "./VoxelPlanet";
import { LockedInfo, LookTile } from "./LookTile";

/**
 * «Моя система» → Оформление: the star in the middle and the backdrop. Fixed looks, no colour
 * editing; locked ones say where to get them (shop or achievement).
 */
const SystemStyleDialog = ({ skins, onSaved }: { skins: PlanetSkinsInfo | null; onSaved: (s: SystemStyle) => void }) => {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<SystemStyle>({ star: "star", backdrop: "bg-space" });
  const [saving, setSaving] = useState(false);
  const owns = (k: string) => !skins || skins.owned.includes(k);
  const [inspect, setInspect] = useState<{ star?: string; backdrop?: string }>({});
  const labelOf = (list: readonly { key: string; label: string }[], k?: string) => list.find((x) => x.key === k)?.label;

  const save = async () => {
    setSaving(true);
    try {
      onSaved(await setSystemStyle(value));
      toast({ title: "Система обновлена" });
      setOpen(false);
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o && skins?.system) setValue(skins.system);
        if (o) setInspect({});
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <Sparkles className="w-4 h-4 mr-2" /> Оформление системы
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Оформление системы</DialogTitle>
          <DialogDescription className="text-base">
            Новые звёзды и фоны открываются в магазине за монеты или за достижения.
          </DialogDescription>
        </DialogHeader>

        <div>
          <p className="text-sm font-semibold text-foreground mb-2">Звезда</p>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {STAR_STYLES.map((s) => (
              <LookTile
                key={s.key}
                label={s.label}
                hint={s.hint}
                open={owns(s.key)}
                active={value.star === s.key}
                inspected={inspect.star === s.key}
                onClick={() =>
                  owns(s.key) ? (setValue((v) => ({ ...v, star: s.key })), setInspect((i) => ({ ...i, star: undefined }))) : setInspect((i) => ({ ...i, star: s.key }))
                }
              >
                <VoxelPlanet seed="star" type={s.key} size={Math.round(48 * Math.min(1.1, s.scale))} spin={false} />
              </LookTile>
            ))}
          </div>
          <LockedInfo
            label={labelOf(STAR_STYLES, inspect.star)}
            source={inspect.star ? skins?.sources[inspect.star] : undefined}
            anyLocked={STAR_STYLES.some((x) => !owns(x.key))}
          />
        </div>

        <div>
          <p className="text-sm font-semibold text-foreground mb-2">Фон</p>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {BACKDROPS.map((b) => (
              <LookTile
                key={b.key}
                label={b.label}
                hint={b.hint}
                open={owns(b.key)}
                active={value.backdrop === b.key}
                inspected={inspect.backdrop === b.key}
                onClick={() =>
                  owns(b.key)
                    ? (setValue((v) => ({ ...v, backdrop: b.key })), setInspect((i) => ({ ...i, backdrop: undefined })))
                    : setInspect((i) => ({ ...i, backdrop: b.key }))
                }
              >
                <span className="block h-12 w-full rounded-lg border border-border/40 bg-card/60" style={BACKDROP_STYLE[b.key]} />
              </LookTile>
            ))}
          </div>
          <LockedInfo
            label={labelOf(BACKDROPS, inspect.backdrop)}
            source={inspect.backdrop ? skins?.sources[inspect.backdrop] : undefined}
            anyLocked={BACKDROPS.some((x) => !owns(x.key))}
          />
        </div>

        <Button variant="cosmic" onClick={save} disabled={saving} className="w-full">
          {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />} Сохранить
        </Button>
      </DialogContent>
    </Dialog>
  );
};

export default SystemStyleDialog;
