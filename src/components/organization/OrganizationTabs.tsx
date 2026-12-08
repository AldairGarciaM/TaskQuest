"use client";

import { ChartColumn, KanbanSquare, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

interface OrganizationTabsProps {
  slug: string;
  memberCount: number;
  /** Owners and admins only. */
  showStats: boolean;
}

export default function OrganizationTabs({ slug, memberCount, showStats }: OrganizationTabsProps) {
  const pathname = usePathname();
  const base = `/organizaciones/${slug}`;
  const tabs = [
    { href: base, label: "Tablero", icon: KanbanSquare },
    { href: `${base}/miembros`, label: `Miembros (${memberCount})`, icon: Users },
    ...(showStats ? [{ href: `${base}/estadisticas`, label: "Estadísticas", icon: ChartColumn }] : []),
  ];

  return (
    <nav aria-label="Secciones de la organización" className="flex gap-1 border-b border-slate-800">
      {tabs.map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px flex items-center gap-2 border-b-2 px-2 py-2.5 sm:px-4 text-sm font-medium transition-colors duration-150",
              active
                ? "border-violet-500 text-slate-50"
                : "border-transparent text-slate-400 hover:border-slate-700 hover:text-slate-200",
            )}
          >
            <Icon size={16} aria-hidden className="max-sm:hidden" />
            <span className="tabular-nums">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
