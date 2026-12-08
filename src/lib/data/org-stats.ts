import { addDays } from "@/lib/calendar";
import type { MemberDTO } from "@/lib/data/organizations";
import { dayKey, dueDateToInput } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { median, summarize, type StatRange, type StatsSummary, type XpEvent } from "@/lib/stats";

interface Totals {
  /** Completed (approved) in the period, and the XP they paid. */
  completed: number;
  xp: number;
  /** Of those, the ones with a due date and how many were handed in by then. */
  dated: number;
  onTime: number;
}

export interface MemberStats extends Totals {
  userId: string;
  firstName: string;
  lastName: string;
  /** Right now, whatever the period. */
  pending: number;
  overdue: number;
  inReview: number;
}

export interface OrgStats extends StatsSummary {
  previousCompleted: number;
  /** The board right now, whatever the period. `pending` includes open and overdue tasks. */
  now: { pending: number; overdue: number; open: number; inReview: number; oldestSubmittedAt: Date | null };
  review: { medianMs: number | null; count: number };
  members: MemberStats[];
  /** Work of people who left the organization or deleted their account; null when there's none. */
  former: Totals | null;
}

const emptyTotals = (): Totals => ({ completed: 0, xp: 0, dated: 0, onTime: 0 });

/** What owners and admins follow: callers must check canManageTasks first. */
export async function getOrgStats(
  organizationId: string,
  members: Pick<MemberDTO, "userId" | "firstName" | "lastName">[],
  range: StatRange,
  today: string,
): Promise<OrgStats> {
  // Twice the range, for the comparison; rows are placed on their local day afterwards.
  const since = new Date(`${addDays(today, -(range * 2))}T00:00:00.000Z`);
  const from = addDays(today, -(range - 1));
  const previousFrom = addDays(from, -range);

  const [done, active] = await Promise.all([
    prisma.orgTask.findMany({
      where: { organizationId, status: "COMPLETED", completedAt: { gte: since } },
      select: { completedById: true, awardedXp: true, difficulty: true, dueDate: true, submittedAt: true, completedAt: true },
    }),
    prisma.orgTask.findMany({
      where: { organizationId, status: { not: "COMPLETED" } },
      select: { status: true, assigneeId: true, dueDate: true, submittedAt: true },
    }),
  ]);

  const stats = new Map<string, MemberStats>(
    members.map(({ userId, firstName, lastName }) => [
      userId,
      { userId, firstName, lastName, ...emptyTotals(), pending: 0, overdue: 0, inReview: 0 },
    ]),
  );
  const former = emptyTotals();
  const events: XpEvent[] = [];
  const reviewTimes: number[] = [];
  let previousCompleted = 0;

  for (const task of done) {
    const day = dayKey(task.completedAt!);
    // Handed in by its due date counts as on time, however long the review took.
    const onTime = task.dueDate ? dayKey(task.submittedAt ?? task.completedAt!) <= dueDateToInput(task.dueDate) : null;
    events.push({ day, xp: task.awardedXp, source: "team", difficulty: task.difficulty, onTime });

    if (day >= previousFrom && day < from) previousCompleted++;
    if (day < from || day > today) continue;

    const totals = (task.completedById && stats.get(task.completedById)) || former;
    totals.completed++;
    totals.xp += task.awardedXp;
    if (onTime !== null) totals.dated++;
    if (onTime) totals.onTime++;
    if (task.submittedAt) reviewTimes.push(task.completedAt!.getTime() - task.submittedAt.getTime());
  }

  const now: OrgStats["now"] = { pending: 0, overdue: 0, open: 0, inReview: 0, oldestSubmittedAt: null };
  for (const task of active) {
    const member = task.assigneeId ? stats.get(task.assigneeId) : undefined;
    if (task.status === "IN_REVIEW") {
      now.inReview++;
      if (member) member.inReview++;
      if (task.submittedAt && (!now.oldestSubmittedAt || task.submittedAt < now.oldestSubmittedAt)) {
        now.oldestSubmittedAt = task.submittedAt;
      }
      continue;
    }
    now.pending++;
    if (!task.assigneeId) now.open++;
    if (member) member.pending++;
    if (task.dueDate && dueDateToInput(task.dueDate) < today) {
      now.overdue++;
      if (member) member.overdue++;
    }
  }

  return {
    ...summarize(events, range, today),
    previousCompleted,
    now,
    review: { medianMs: median(reviewTimes), count: reviewTimes.length },
    members: [...stats.values()].sort(
      (a, b) => b.completed - a.completed || b.xp - a.xp || a.firstName.localeCompare(b.firstName, "es"),
    ),
    former: former.completed > 0 ? former : null,
  };
}
