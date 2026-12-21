import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import VoxelPlanet from "@/components/space/VoxelPlanet";
import { seedColors } from "@/components/space/PixelPlanet";
import { safeHref } from "@/lib/utils";
import { Download, ExternalLink } from "lucide-react";

export interface ViewableProject {
  id: string;
  title: string;
  description: string | null;
  linkUrl: string | null;
  fileName: string | null;
  fileUrl: string | null;
  /** Inline link to the picture, when the file is an image. */
  previewUrl?: string | null;
  planetType?: string | null;
  colorFrom?: string | null;
  colorTo?: string | null;
  createdAt: string;
}

/** A child's project as a parent sees it: the planet, what it is about, the picture or file, the link. */
const ProjectViewDialog = ({
  project,
  author,
  onClose,
}: {
  project: ViewableProject | null;
  author: string;
  onClose: () => void;
}) => {
  if (!project) return null;
  const [from, to] = seedColors(project.id);
  const link = safeHref(project.linkUrl);
  const added = new Date(project.createdAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
  const empty = !project.description && !project.fileUrl && !link;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader className="flex-row items-center gap-4 space-y-0 text-left">
          <VoxelPlanet
            seed={project.id}
            from={project.colorFrom ?? from}
            to={project.colorTo ?? to}
            type={project.planetType}
            size={72}
            title={`Планета «${project.title}»`}
          />
          <div className="min-w-0">
            <DialogTitle className="font-heading text-xl leading-snug break-words">{project.title}</DialogTitle>
            <DialogDescription>
              {author} · добавлен {added}
            </DialogDescription>
          </div>
        </DialogHeader>

        {project.previewUrl && (
          <a href={project.previewUrl} target="_blank" rel="noreferrer" className="block rounded-2xl overflow-hidden border border-border/50 bg-black/30">
            <img src={project.previewUrl} alt={project.title} className="w-full max-h-[50vh] object-contain" loading="lazy" />
          </a>
        )}

        {project.description && <p className="text-base text-foreground/90 whitespace-pre-line break-words">{project.description}</p>}

        {empty && (
          <p className="text-muted-foreground">
            К этому проекту не добавлены описание, файл или ссылка — только название.
          </p>
        )}

        {(project.fileUrl || link) && (
          <div className="flex flex-wrap gap-2 pt-1">
            {link && (
              <a href={link} target="_blank" rel="noreferrer">
                <Button variant="cosmic">
                  <ExternalLink className="w-4 h-4 mr-2" /> Открыть проект
                </Button>
              </a>
            )}
            {project.fileUrl && (
              <a href={project.fileUrl} target="_blank" rel="noreferrer">
                <Button variant="glass" className="max-w-[18rem]">
                  <Download className="w-4 h-4 mr-2 shrink-0" />
                  <span className="truncate">Скачать {project.fileName || "файл"}</span>
                </Button>
              </a>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ProjectViewDialog;
