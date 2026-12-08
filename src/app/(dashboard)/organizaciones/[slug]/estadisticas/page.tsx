import { Hourglass, Sparkles, Timer } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import ColumnChart, { type ChartColumn } from "@/components/stats/ColumnChart";
import { SERIES_COLORS } from "@/components/stats/chart-utils";
import PeriodChange from "@/components/stats/PeriodChange";
import RangeNav from "@/components/stats/RangeNav";
import StatTile from "@/components/stats/StatTile";
import { relativeDayLabel, shortDayLabel, weekdayLabel } from "@/lib/calendar";
import { getOrgStats, type OrgStats } from "@/lib/data/org-stats";
import { dayKey } from "@/lib/dates";
import { canManageTasks } from "@/lib/organizations/permissions";
import { bucketDays, durationLabel, parseRangeParam } from "@/lib/stats";
import { cn } from "@/lib/utils";

import { loadOrganization } from "../organization";

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ rango?: string | string[] }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { organization } = await loadOrganization((await params).slug);
  return { title: `Estadísticas de ${organization.name} · TaskQuest` };
}

function rate({ onTime, dated }: { onTime: number; dated: number }) {
  return dated > 0 ? `${Math.round((onTime / dated) * 100)}%` : "—";
}

export default async function OrganizationStatsPage({ params, searchParams }: PageProps) {
  const { user, organization } = await loadOrganization((await params).slug);
  const basePath = `/organizaciones/${organization.slug}`;
  if (!canManageTasks(organization.myRole)) redirect(basePath);

  const range = parseRangeParam((await searchParams).rango);
  const now = new Date();
  const today = dayKey(now);
  const stats = await getOrgStats(organization.id, organization.members, range, today);

  const weekly = bucketDays(range) > 1;
  const chartTitle = `Tareas completadas por ${weekly ? "semana" : "día"}`;
  const columns: ChartColumn<"tasks">[] = stats.buckets.map((b) => ({
    key: b.from,
    label: range === 7 ? weekdayLabel(b.from) : shortDayLabel(b.from),
    title: weekly ? `${shortDayLabel(b.from)} – ${shortDayLabel(b.to)}` : relativeDayLabel(b.from, today),
    values: { tasks: b.tasks },
  }));

  return (
    <div className="space-y-8">
      <BoardNow board={stats.now} now={now} />

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-xl font-semibold">Rendimiento</h2>
          <RangeNav basePath={`${basePath}/estadisticas`} range={range} />
        </div>

        <section aria-label="Resumen del periodo" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[1.3fr_1fr_1fr_1fr]">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Tareas completadas en {range} días</p>
            <p className="mt-1 text-5xl font-bold text-slate-50 tabular-nums">{stats.completed}</p>
            <PeriodChange
              current={stats.completed}
              previous={stats.previousCompleted}
              range={range}
              empty="Sin tareas en el periodo anterior para comparar"
            />
          </div>
          <StatTile
            icon={Timer}
            label="Entregadas a tiempo"
            value={rate(stats)}
            detail={stats.dated === 0 ? "Ninguna tenía fecha límite" : `${stats.onTime} de ${stats.dated} con fecha límite`}
          />
          <StatTile
            icon={Hourglass}
            label="Tiempo de revisión"
            value={stats.review.medianMs === null ? "—" : durationLabel(stats.review.medianMs)}
            detail={
              stats.review.count === 0
                ? "Ninguna pasó por revisión"
                : `Mediana de ${stats.review.count} ${stats.review.count === 1 ? "tarea revisada" : "tareas revisadas"}`
            }
          />
          <StatTile
            icon={Sparkles}
            label="XP repartida"
            value={stats.xp.toLocaleString("es-MX")}
            detail="Por tareas de esta organización"
          />
        </section>

        <section aria-labelledby="completed-heading" className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <h3 id="completed-heading" className="font-semibold">
            {chartTitle}
          </h3>
          <p className="mb-6 text-sm text-slate-400">Cuentan el día en que se aprobaron.</p>
          <ColumnChart
            title={chartTitle}
            columns={columns}
            series={[{ key: "tasks", label: "Tareas", color: SERIES_COLORS.team }]}
            unit="tareas"
            labelEvery={range === 30 ? 5 : range === 90 ? 2 : 1}
            height={170}
          />
        </section>

        <MembersTable stats={stats} myUserId={user.id} />
      </div>
    </div>
  );
}

function BoardNow({ board, now }: { board: OrgStats["now"]; now: Date }) {
  const waiting = board.oldestSubmittedAt
    ? `La más antigua espera hace ${durationLabel(now.getTime() - board.oldestSubmittedAt.getTime())}`
    : "Nada por revisar";
  const items = [
    { label: "Pendientes", value: board.pending, detail: "Con responsable o libres" },
    {
      label: "Vencidas",
      value: board.overdue,
      detail: board.overdue > 0 ? "Pasaron su fecha límite" : "Todo en fecha",
      alert: board.overdue > 0,
    },
    { label: "En revisión", value: board.inReview, detail: waiting },
    { label: "Libres", value: board.open, detail: board.open > 0 ? "Nadie las ha tomado" : "Todas tienen responsable" },
  ];

  return (
    <section aria-labelledby="now-heading" className="space-y-4">
      <h2 id="now-heading" className="text-xl font-semibold">
        El tablero ahora
      </h2>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-slate-800 bg-slate-800 lg:grid-cols-4">
        {items.map(({ label, value, detail, alert }) => (
          <div key={label} className="bg-slate-900 p-5">
            <dt className="text-sm text-slate-400">{label}</dt>
            <dd className={cn("mt-1 text-3xl font-semibold tabular-nums", alert ? "text-rose-300" : "text-slate-50")}>
              {value}
            </dd>
            <dd className="mt-1 text-xs text-slate-500">{detail}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const numberCell = "px-4 py-3 text-right tabular-nums";

function MembersTable({ stats, myUserId }: { stats: OrgStats; myUserId: string }) {
  const { members, former } = stats;
  const max = Math.max(...members.map((m) => m.completed), former?.completed ?? 0, 1);

  return (
    <section aria-labelledby="members-heading" className="rounded-2xl border border-slate-800 bg-slate-900">
      <div className="p-5 pb-3">
        <h3 id="members-heading" className="font-semibold">
          Por persona
        </h3>
        <p className="text-sm text-slate-400">Lo que completó cada quien en el periodo y lo que tiene ahora.</p>
      </div>
      <div
        role="region"
        aria-labelledby="members-heading"
        tabIndex={0}
        className="overflow-x-auto rounded-b-2xl focus-visible:ring-2 focus-visible:ring-violet-500/40 focus-visible:outline-none"
      >
        <table className="w-full min-w-3xl text-left text-sm">
          <thead className="border-b border-slate-800 text-xs text-slate-400">
            <tr>
              {["Persona", "Completadas"].map((label) => (
                <th key={label} scope="col" className="px-4 py-2 font-medium first:pl-5">
                  {label}
                </th>
              ))}
              {["A tiempo", "XP", "Pendientes", "Vencidas", "En revisión"].map((label) => (
                <th key={label} scope="col" className="px-4 py-2 text-right font-medium last:pr-5">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-slate-200">
            {members.map((member) => (
              <tr key={member.userId}>
                <th scope="row" className="max-w-56 truncate py-3 pr-4 pl-5 font-medium text-slate-100">
                  {member.firstName} {member.lastName}
                  {member.userId === myUserId && <span className="ml-1 text-xs font-normal text-slate-500">(tú)</span>}
                </th>
                <CompletedCell value={member.completed} max={max} />
                <td className={numberCell}>{rate(member)}</td>
                <td className={numberCell}>{member.xp.toLocaleString("es-MX")}</td>
                <td className={numberCell}>{member.pending}</td>
                <td className={cn(numberCell, member.overdue > 0 && "font-semibold text-rose-300")}>{member.overdue}</td>
                <td className={cn(numberCell, "pr-5")}>{member.inReview}</td>
              </tr>
            ))}
            {former && (
              <tr className="text-slate-400">
                <th scope="row" className="py-3 pr-4 pl-5 font-normal">
                  Personas que ya no están
                </th>
                <CompletedCell value={former.completed} max={max} />
                <td className={numberCell}>{rate(former)}</td>
                <td className={numberCell}>{former.xp.toLocaleString("es-MX")}</td>
                <td className={numberCell}>—</td>
                <td className={numberCell}>—</td>
                <td className={cn(numberCell, "pr-5")}>—</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function CompletedCell({ value, max }: { value: number; max: number }) {
  return (
    <td className="w-56 px-4 py-3">
      <span className="flex items-center gap-2">
        <span
          className="h-3 rounded-r-[4px]"
          style={{
            width: `calc((100% - 2.5rem) * ${value / max})`,
            minWidth: value > 0 ? 4 : 0,
            backgroundColor: SERIES_COLORS.team,
          }}
          aria-hidden
        />
        <span className="font-semibold tabular-nums">{value}</span>
      </span>
    </td>
  );
}
