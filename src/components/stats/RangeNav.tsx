import Link from "next/link";

import { STAT_RANGES, type StatRange } from "@/lib/stats";
import { cn } from "@/lib/utils";

/** Links to the same page with `?rango=` 7, 30 or 90 days. */
export default function RangeNav({ basePath, range }: { basePath: string; range: StatRange }) {
  return (
    <nav aria-label="Periodo" className="flex flex-wrap rounded-xl border border-slate-800 bg-slate-900 p-1">
      {STAT_RANGES.map((value) => (
        <Link
          key={value}
          href={`${basePath}?rango=${value}`}
          scroll={false}
          aria-current={value === range ? "page" : undefined}
          className={cn(
            "rounded-lg px-3 py-1.5 text-sm transition-colors duration-150",
            value === range ? "bg-slate-800 text-slate-50" : "text-slate-400 hover:text-slate-200",
          )}
        >
          {value} días
        </Link>
      ))}
    </nav>
  );
}
