import { dayKey, startOfDayInZone } from "@/lib/dates";

/** A calendar month, 1-based like the "YYYY-MM" in the URL. */
export interface YearMonth {
  year: number;
  month: number;
}

export interface CalendarDay {
  /** "YYYY-MM-DD", same shape as TaskDTO.dueDate. */
  key: string;
  day: number;
  inMonth: boolean;
}

const MONTH_PARAM = /^(\d{4})-(0[1-9]|1[0-2])$/;

export const WEEKDAY_LABELS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;

/** The month in `?mes=YYYY-MM`, or the current one when it's missing or malformed. */
export function parseMonthParam(param: string | string[] | undefined, now = new Date()): YearMonth {
  const match = typeof param === "string" ? MONTH_PARAM.exec(param) : null;
  if (match) {
    const year = Number(match[1]);
    if (year >= 2000 && year <= 2100) return { year, month: Number(match[2]) };
  }
  const [year, month] = dayKey(now).split("-").map(Number);
  return { year, month };
}

export function monthParam({ year, month }: YearMonth): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function shiftMonth({ year, month }: YearMonth, delta: number): YearMonth {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** Instants the month starts and ends in APP_TIME_ZONE: [start, end). */
export function monthBounds(ym: YearMonth): { start: Date; end: Date } {
  return {
    start: startOfDayInZone(`${monthParam(ym)}-01`),
    end: startOfDayInZone(`${monthParam(shiftMonth(ym, 1))}-01`),
  };
}

function utcKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Whole weeks (Monday first) that cover the month: 4 to 6 rows of 7 days. */
export function monthGrid({ year, month }: YearMonth): CalendarDay[] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const leading = (first.getUTCDay() + 6) % 7;
  const total = Math.ceil((leading + daysInMonth) / 7) * 7;

  return Array.from({ length: total }, (_, i) => {
    const date = new Date(Date.UTC(year, month - 1, 1 - leading + i));
    return { key: utcKey(date), day: date.getUTCDate(), inMonth: date.getUTCMonth() === month - 1 };
  });
}

/** The day key `delta` days after `key` (negative goes back). */
export function addDays(key: string, delta: number): string {
  const date = new Date(`${key}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return utcKey(date);
}

/** A "YYYY-MM-DD" from the URL, or null when it isn't a real date. */
export function parseDayParam(param: string | string[] | undefined): string | null {
  if (typeof param !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(param)) return null;
  const date = new Date(`${param}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && utcKey(date) === param ? param : null;
}

/** Monday of the week (Monday first) that contains `key`. */
export function startOfWeek(key: string): string {
  const weekday = (new Date(`${key}T00:00:00.000Z`).getUTCDay() + 6) % 7;
  return addDays(key, -weekday);
}

/** The seven day keys of the week that starts on `monday`. */
export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export type CalendarViewMode = "month" | "week";

/** Holds the last CalendarViewMode shown in this browser. */
export const CALENDAR_VIEW_COOKIE = "tq-calendar-view";

/**
 * The view the URL asks for (`?vista=mes|semana`, or implied by `mes` / `semana`); without one,
 * the last one used, and the month the first time.
 */
export function parseViewParam(
  params: Partial<Record<"vista" | "mes" | "semana", string | string[]>>,
  remembered?: string,
): CalendarViewMode {
  if (params.vista === "semana") return "week";
  if (params.vista === "mes" || params.mes) return "month";
  if (params.semana) return "week";
  return remembered === "week" ? "week" : "month";
}

/** First and last day keys shown by monthGrid, inclusive. */
export function gridRange(ym: YearMonth): { from: string; to: string } {
  const grid = monthGrid(ym);
  return { from: grid[0].key, to: grid[grid.length - 1].key };
}

const monthFormatter = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" });
const longDayFormatter = new Intl.DateTimeFormat("es-MX", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

const weekdayFormatter = new Intl.DateTimeFormat("es-MX", { weekday: "short", timeZone: "UTC" });
const shortMonthFormatter = new Intl.DateTimeFormat("es-MX", { month: "short", timeZone: "UTC" });
const monthNameFormatter = new Intl.DateTimeFormat("es-MX", { month: "long", timeZone: "UTC" });

/** "mié" */
export function weekdayLabel(key: string): string {
  return weekdayFormatter.format(new Date(`${key}T00:00:00.000Z`)).replace(".", "");
}

/** "Hoy", "Mañana" or "vie 30 oct" */
export function relativeDayLabel(key: string, today: string): string {
  if (key === today) return "Hoy";
  if (key === addDays(today, 1)) return "Mañana";
  const date = new Date(`${key}T00:00:00.000Z`);
  const month = shortMonthFormatter.format(date).replace(".", "");
  return `${weekdayLabel(key)} ${date.getUTCDate()} ${month}`;
}

/** "octubre de 2026" */
export function monthLabel({ year, month }: YearMonth): string {
  return monthFormatter.format(new Date(Date.UTC(year, month - 1, 1)));
}

/** "2 – 8 de noviembre de 2026", "27 de octubre – 2 de noviembre de 2026" or across years in full. */
export function weekLabel(monday: string): string {
  const start = new Date(`${monday}T00:00:00.000Z`);
  const end = new Date(`${addDays(monday, 6)}T00:00:00.000Z`);
  const month = (date: Date) => monthNameFormatter.format(date);
  if (start.getUTCFullYear() !== end.getUTCFullYear()) {
    return `${start.getUTCDate()} de ${month(start)} de ${start.getUTCFullYear()} – ${end.getUTCDate()} de ${month(end)} de ${end.getUTCFullYear()}`;
  }
  const from =
    start.getUTCMonth() === end.getUTCMonth() ? `${start.getUTCDate()}` : `${start.getUTCDate()} de ${month(start)}`;
  return `${from} – ${end.getUTCDate()} de ${month(end)} de ${end.getUTCFullYear()}`;
}

/** "miércoles, 28 de octubre" */
export function dayLabel(key: string): string {
  return longDayFormatter.format(new Date(`${key}T00:00:00.000Z`));
}

const shortDayFormatter = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });

/** "28 oct", for chart axes. */
export function shortDayLabel(key: string): string {
  return shortDayFormatter.format(new Date(`${key}T00:00:00.000Z`)).replace(".", "");
}
