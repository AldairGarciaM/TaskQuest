import { describe, expect, it } from "vitest";

import type { Prisma } from "@/generated/prisma/client";
import { getOrgStats } from "@/lib/data/org-stats";
import { dueDateFromInput } from "@/lib/dates";
import { prisma } from "@/lib/prisma";

import { createUser } from "./helpers";

const TODAY = "2026-10-28";
const HOUR = 60 * 60 * 1000;
/** Noon in Mexico City, so the local day is unambiguous. */
const at = (day: string) => new Date(`${day}T18:00:00.000Z`);

async function setup() {
  const [ana, beto, gone] = [await createUser(), await createUser(), await createUser()];
  const organization = await prisma.organization.create({ data: { name: "Equipo", slug: `equipo-${Date.now()}` } });
  const other = await prisma.organization.create({ data: { name: "Otro", slug: `otro-${Date.now()}` } });
  const add = (data: Partial<Prisma.OrgTaskUncheckedCreateInput>) =>
    prisma.orgTask.create({ data: { organizationId: organization.id, title: "Tarea", xpReward: 10, ...data } });
  const done = (userId: string | null, day: string, data: Partial<Prisma.OrgTaskUncheckedCreateInput> = {}) =>
    add({ status: "COMPLETED", completedById: userId, completedAt: at(day), awardedXp: 10, ...data });
  return { ana, beto, gone, organization, other, add, done };
}

describe("getOrgStats", () => {
  it("adds up the period per person, judging punctuality by the hand-in day", async () => {
    const { ana, beto, gone, organization, other, done } = await setup();
    // Handed in on its due date, approved two days later: on time.
    await done(ana.id, "2026-10-27", { dueDate: dueDateFromInput("2026-10-25"), submittedAt: at("2026-10-25") });
    await done(ana.id, "2026-10-28", {
      dueDate: dueDateFromInput("2026-10-26"),
      submittedAt: new Date(at("2026-10-28").getTime() - 2 * HOUR),
    });
    await done(beto.id, "2026-10-28", { awardedXp: 50 });
    await done(gone.id, "2026-10-26");
    await done(null, "2026-10-26");
    // Previous period, and another organization.
    await done(beto.id, "2026-10-20");
    await done(ana.id, "2026-10-28", { organizationId: other.id });

    const stats = await getOrgStats(organization.id, [ana, beto].map((u) => ({ ...u, userId: u.id })), 7, TODAY);
    expect(stats).toMatchObject({ completed: 5, previousCompleted: 1, xp: 90, dated: 2, onTime: 1 });
    expect(stats.members).toEqual([
      expect.objectContaining({ userId: ana.id, completed: 2, xp: 20, dated: 2, onTime: 1 }),
      expect.objectContaining({ userId: beto.id, completed: 1, xp: 50, dated: 0 }),
    ]);
    expect(stats.former).toEqual({ completed: 2, xp: 20, dated: 0, onTime: 0 });
    expect(stats.review).toEqual({ medianMs: 25 * HOUR, count: 2 });
    expect(stats.buckets.find((b) => b.from === TODAY)?.tasks).toBe(2);
  });

  it("describes the board right now", async () => {
    const { ana, beto, organization, add } = await setup();
    await add({ assigneeId: ana.id, dueDate: dueDateFromInput("2026-10-27") });
    await add({ assigneeId: ana.id, dueDate: dueDateFromInput(TODAY) });
    await add({ dueDate: dueDateFromInput("2026-10-01") });
    await add({ assigneeId: beto.id, status: "IN_REVIEW", submittedAt: at("2026-10-27"), dueDate: dueDateFromInput("2026-10-01") });
    await add({ assigneeId: beto.id, status: "IN_REVIEW", submittedAt: at("2026-10-26") });

    const stats = await getOrgStats(organization.id, [ana, beto].map((u) => ({ ...u, userId: u.id })), 7, TODAY);
    expect(stats.now).toEqual({ pending: 3, overdue: 2, open: 1, inReview: 2, oldestSubmittedAt: at("2026-10-26") });
    expect(stats.members.find((m) => m.userId === ana.id)).toMatchObject({ pending: 2, overdue: 1, inReview: 0 });
    expect(stats.members.find((m) => m.userId === beto.id)).toMatchObject({ pending: 0, overdue: 0, inReview: 2 });
    expect(stats.former).toBeNull();
    expect(stats.review).toEqual({ medianMs: null, count: 0 });
  });
});
