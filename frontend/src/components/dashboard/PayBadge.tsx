import { AlertTriangle, Hourglass } from "lucide-react";

export type PayState = "OK" | "LOW" | "UNPAID" | "NONE";
export interface PayStatus {
  remaining: number;
  scheduled: boolean;
  state: PayState;
}

/** «Занимается без оплаты» (red) / «Пакет заканчивается» (amber); nothing when all is fine. */
const PayBadge = ({ pay }: { pay?: PayStatus | null }) => {
  if (pay?.state === "UNPAID") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-semibold text-red-300">
        <AlertTriangle className="w-3.5 h-3.5" /> Занимается без оплаты
      </span>
    );
  }
  if (pay?.state === "LOW") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-xs font-semibold text-amber-300">
        <Hourglass className="w-3.5 h-3.5" /> Пакет заканчивается · {pay.remaining}
      </span>
    );
  }
  return null;
};

export default PayBadge;
