import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

const StepCard = ({
  n,
  icon: Icon,
  title,
  hint,
  done,
  status,
  children,
}: {
  n?: number;
  icon: LucideIcon;
  title: string;
  hint: string;
  done: boolean;
  status: string;
  children: ReactNode;
}) => (
  <div className="rounded-2xl border border-border/60 bg-card/40 p-4 sm:p-5">
    <div className="flex flex-wrap items-start gap-3">
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
          done ? "bg-emerald-500/15 text-emerald-300" : "bg-white/5 text-muted-foreground"
        }`}
      >
        <Icon className="h-5 w-5" />
      </span>
      {/* The status sits next to the title (under it on phones), so the hint keeps the full width. */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="font-semibold text-foreground">
            {n ? `${n}. ` : ""}
            {title}
          </h3>
          <span
            className={`rounded-full px-2.5 py-0.5 text-sm ${
              done ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-400/10 text-amber-300"
            }`}
          >
            {status}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
      </div>
    </div>
    <div className="mt-4 space-y-3">{children}</div>
  </div>
);

export default StepCard;
