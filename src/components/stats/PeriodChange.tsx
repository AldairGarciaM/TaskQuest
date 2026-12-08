import { ArrowDownRight, ArrowUpRight } from "lucide-react";

import { percentChange, type StatRange } from "@/lib/stats";
import { cn } from "@/lib/utils";

interface PeriodChangeProps {
  current: number;
  previous: number;
  range: StatRange;
  /** Shown when the previous period was empty. */
  empty: string;
}

export default function PeriodChange({ current, previous, range, empty }: PeriodChangeProps) {
  const change = percentChange(current, previous);

  return (
    <p className="mt-2 flex flex-wrap items-center gap-1 text-sm">
      {change === null ? (
        <span className="text-slate-500">{empty}</span>
      ) : (
        <>
          <span className={cn("flex items-center gap-0.5 font-semibold", change >= 0 ? "text-emerald-300" : "text-rose-300")}>
            {change >= 0 ? <ArrowUpRight size={15} aria-hidden /> : <ArrowDownRight size={15} aria-hidden />}
            {change > 0 ? "+" : ""}
            {change}%
          </span>
          <span className="text-slate-500">vs. los {range} días anteriores</span>
        </>
      )}
    </p>
  );
}
