import type { LucideIcon } from "lucide-react";

interface StatTileProps {
  icon: LucideIcon;
  label: string;
  value: string;
  detail: string;
}

export default function StatTile({ icon: Icon, label, value, detail }: StatTileProps) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
      <p className="flex items-center gap-2 text-sm text-slate-400">
        <Icon size={15} className="text-slate-500" aria-hidden /> {label}
      </p>
      <p className="mt-2 text-3xl font-semibold text-slate-50 tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{detail}</p>
    </div>
  );
}
