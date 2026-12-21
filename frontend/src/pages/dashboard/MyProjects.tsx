import { useEffect, useState } from "react";
import { safeHref } from "@/lib/utils";
import { motion } from "framer-motion";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import {
  fetchMyProjects,
  createProject,
  deleteProject,
  fetchPlanetSkins,
  setProjectPlanet,
  type MyProject,
  type PlanetSkinsInfo,
} from "@/api/projects";
import { Plus, Loader2, Trash2, Paperclip, ExternalLink, Save, Palette } from "lucide-react";
import { seedColors } from "@/components/space/PixelPlanet";
import VoxelPlanet, { defaultPlanetType } from "@/components/space/VoxelPlanet";
import PlanetEditor, { type PlanetValue } from "@/components/space/PlanetEditor";
import PlanetSystem from "@/components/space/PlanetSystem";
import SystemStyleDialog from "@/components/space/SystemStyleDialog";
import { useAuth } from "@/contexts/AuthContext";
import { SITE } from "@/lib/site";

/** The look a project planet has now: what the student chose, or the defaults from its id. */
const planetOf = (p: MyProject): PlanetValue => {
  const [from, to] = seedColors(p.id);
  return { planetType: p.planetType ?? defaultPlanetType(p.id), colorFrom: p.colorFrom ?? from, colorTo: p.colorTo ?? to };
};

const PlanetDialog = ({ project, skins, onSaved }: { project: MyProject; skins: PlanetSkinsInfo | null; onSaved: () => void }) => {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<PlanetValue>(() => planetOf(project));
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await setProjectPlanet(project.id, { planetType: value.planetType!, colorFrom: value.colorFrom, colorTo: value.colorTo });
      toast({ title: "Планета обновлена" });
      setOpen(false);
      onSaved();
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
        if (o) setValue(planetOf(project));
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Palette className="w-4 h-4 mr-1.5" /> Планета
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Планета «{project.title}»</DialogTitle>
        </DialogHeader>
        <PlanetEditor seed={project.id} value={value} onChange={setValue} owned={skins?.owned} sources={skins?.sources} />
        <p className="text-sm text-muted-foreground">
          Цвета можно менять у любого вида.
        </p>
        <Button variant="cosmic" onClick={save} disabled={saving} className="w-full">
          {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />} Сохранить
        </Button>
      </DialogContent>
    </Dialog>
  );
};

const AddDialog = ({ onSaved }: { onSaved: () => void }) => {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const reset = () => {
    setTitle("");
    setDescription("");
    setLinkUrl("");
    setFile(null);
  };

  const save = async () => {
    if (!title.trim()) {
      toast({ title: "Укажите название", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const res = await createProject({ title: title.trim(), description, linkUrl, file });
      toast({
        title: "В твоей системе новая планета! 🪐",
        description: res?.awarded?.length ? `Достижение: ${res.awarded.join(", ")}` : undefined,
      });
      setOpen(false);
      reset();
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
        <Button variant="cosmic">
          <Plus className="w-4 h-4 mr-2" /> Создать планету
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Новая планета — новый проект</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Название</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Моя первая игра" />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Описание</label>
            <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="О чём проект, что умеет…" />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Ссылка (необязательно)</label>
            <Input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://…" />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Файл проекта (необязательно)</label>
            <Input
              type="file"
              accept=".pdf,.docx,.zip,image/*,application/pdf,application/zip"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            {file && <p className="text-xs text-muted-foreground">{file.name}</p>}
          </div>
          <Button variant="cosmic" className="w-full" onClick={save} disabled={saving}>
            <Save className="w-4 h-4 mr-2" />
            {saving ? "Сохраняем…" : "Сохранить"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

const MyProjects = () => {
  const { toast } = useToast();
  const { user } = useAuth();
  const [projects, setProjects] = useState<MyProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [skins, setSkins] = useState<PlanetSkinsInfo | null>(null);

  const load = () =>
    Promise.all([fetchMyProjects(), fetchPlanetSkins().catch(() => null)])
      .then(([list, sk]) => {
        setProjects(list);
        setSkins(sk);
      })
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const remove = async (p: MyProject) => {
    if (!window.confirm(`Удалить проект «${p.title}»?`)) return;
    try {
      await deleteProject(p.id);
      toast({ title: "Проект удалён" });
      load();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };

  return (
    <DashboardLayout title="Моя система">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-base text-muted-foreground max-w-md">
            Каждый твой проект — планета в твоей собственной звёздной системе. Создавай игры, сайты и дизайн — и смотри,
            как растёт твоя вселенная.
          </p>
          <div className="flex flex-wrap gap-2">
            <SystemStyleDialog skins={skins} onSaved={(system) => setSkins((s) => (s ? { ...s, system } : s))} />
            <AddDialog onSaved={load} />
          </div>
        </div>

        {/* The child's own star system: the star is the child, planets are their projects. */}
        {!loading && (
          <Card variant="glass" className="overflow-hidden">
            <CardContent className="p-2 md:p-4">
              <PlanetSystem
                centerLabel={user?.name || SITE.student}
                star={skins?.system?.star}
                backdrop={skins?.system?.backdrop}
                period={18}
                bodies={projects.map((p) => {
                  const v = planetOf(p);
                  return { id: p.id, seed: p.id, label: p.title, from: v.colorFrom, to: v.colorTo, type: v.planetType };
                })}
              />
              {projects.length === 0 && (
                <p className="text-center text-base text-muted-foreground -mt-6 pb-2">
                  Пока здесь только твоя звезда. Добавь первый проект — и вокруг неё появится первая планета.
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : projects.length === 0 ? null : (
          <div className="grid sm:grid-cols-2 gap-4">
            {projects.map((p, i) => (
              <motion.div
                key={p.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
              >
                <Card variant="glow" className="h-full">
                  <CardContent className="p-5 flex flex-col h-full">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <VoxelPlanet seed={p.id} from={planetOf(p).colorFrom} to={planetOf(p).colorTo} type={planetOf(p).planetType} size={48} className="shrink-0" />
                        <h3 className="font-heading font-bold text-foreground break-words">{p.title}</h3>
                      </div>
                      <Button variant="ghost" size="icon" className="text-destructive shrink-0 -mt-1 -mr-1" onClick={() => remove(p)}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                    {p.description && <p className="text-sm text-muted-foreground mt-1 flex-1">{p.description}</p>}
                    <div className="flex flex-wrap gap-2 mt-3">
                      <PlanetDialog project={p} skins={skins} onSaved={load} />
                      {p.fileUrl && (
                        <a
                          href={p.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border/50 bg-card/40 px-3 py-1.5 text-sm text-primary hover:border-primary/50"
                        >
                          <Paperclip className="w-3.5 h-3.5" />
                          {p.fileName || "Файл"}
                        </a>
                      )}
                      {p.linkUrl && (
                        <a
                          href={safeHref(p.linkUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border/50 bg-card/40 px-3 py-1.5 text-sm text-primary hover:border-primary/50"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Ссылка
                        </a>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default MyProjects;
