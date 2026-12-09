import { describe, expect, it } from "vitest";

import { approveOrgTask, createOrgTask, reopenOrgTask, submitOrgTask } from "@/app/actions/org-tasks";
import { createTask, setTaskCompleted } from "@/app/actions/tasks";
import { getHistory, historyXp, parseCursor, parseHistoryFilter } from "@/lib/data/history";
import { addUserXp } from "@/lib/gamification/server";
import { prisma } from "@/lib/prisma";

import { createSignedInUser, createUser, signInAs } from "./helpers";

const at = (iso: string) => new Date(iso);

async function seed() {
  const me = await createUser();
  const reviewer = await createUser({ firstName: "Lucía" });
  const other = await createUser();
  const organization = await prisma.organization.create({ data: { name: "Equipo", slug: `equipo-${Date.now()}` } });

  // A mission and the bonus it triggered share the same instant.
  const tie = at("2026-10-27T18:00:00.000Z");
  await prisma.task.createMany({
    data: [
      { userId: me.id, title: "Hecha", difficulty: "HARD", xpReward: 50, status: "COMPLETED", completedAt: tie },
      { userId: me.id, title: "Vieja", difficulty: "EASY", xpReward: 10, status: "COMPLETED", completedAt: at("2026-10-20T18:00:00.000Z") },
      { userId: me.id, title: "Pendiente", difficulty: "EASY", xpReward: 10, status: "PENDING" },
      { userId: other.id, title: "Ajena", difficulty: "EASY", xpReward: 10, status: "COMPLETED", completedAt: tie },
    ],
  });
  await prisma.dailyMission.createMany({
    data: [
      { userId: me.id, day: "2026-10-27", type: "COMPLETE_HARD", target: 1, xpReward: 40, rewardedAt: tie },
      { userId: me.id, day: "2026-10-27", type: "COMPLETE_TASKS", target: 3, xpReward: 30 },
    ],
  });
  await prisma.orgTask.create({
    data: {
      organizationId: organization.id,
      title: "De equipo",
      difficulty: "MEDIUM",
      xpReward: 25,
      awardedXp: 25,
      status: "COMPLETED",
      assigneeId: me.id,
      completedById: me.id,
      reviewedById: reviewer.id,
      completedAt: at("2026-10-28T15:00:00.000Z"),
    },
  });
  await prisma.userAchievement.create({ data: { userId: me.id, key: "first-quest", unlockedAt: at("2026-10-20T18:00:01.000Z") } });
  return { me, reviewer };
}

describe("getHistory", () => {
  it("merges everything I achieved, newest first", async () => {
    const { me } = await seed();
    const { items, nextCursor } = await getHistory(me.id);

    expect(items.map((i) => i.kind)).toEqual(["team", "personal", "bonus", "achievement", "personal"]);
    expect(items[0]).toMatchObject({ title: "De equipo", xp: 25, approvedBy: expect.stringMatching(/^Lucía /) });
    expect(items[2]).toMatchObject({ mission: "COMPLETE_HARD", xp: 40 });
    expect(nextCursor).toBeNull();
  });

  it("filters by kind", async () => {
    const { me } = await seed();
    expect((await getHistory(me.id, { filter: "missions" })).items.map((i) => i.kind)).toEqual(["personal", "bonus", "personal"]);
    expect((await getHistory(me.id, { filter: "team" })).items).toHaveLength(1);
    expect((await getHistory(me.id, { filter: "achievements" })).items).toEqual([
      expect.objectContaining({ kind: "achievement", key: "first-quest" }),
    ]);
  });

  it("pages backwards without splitting items that happened at the same instant", async () => {
    const { me } = await seed();
    const first = await getHistory(me.id, { limit: 2 });
    // The second item ties with the third (mission + its bonus), so both stay on this page.
    expect(first.items.map((i) => i.kind)).toEqual(["team", "personal", "bonus"]);
    expect(first.nextCursor).toBe("2026-10-27T18:00:00.000Z");

    const second = await getHistory(me.id, { limit: 2, before: parseCursor(first.nextCursor!) });
    expect(second.items.map((i) => i.kind)).toEqual(["achievement", "personal"]);
    expect(second.nextCursor).toBeNull();
  });

  it("records the level a mission reaches and drops it when the mission is undone", async () => {
    const me = await createSignedInUser({ xp: 90 });
    await createTask({ title: "Sube", difficulty: "EASY" });
    const task = await prisma.task.findFirstOrThrow({ where: { userId: me.id } });
    const levels = async () =>
      (await getHistory(me.id, { filter: "achievements" })).items.flatMap((i) => (i.kind === "level" ? [i.level] : []));

    expect(await setTaskCompleted(task.id, true)).toMatchObject({ ok: true, level: 2, leveledUp: true });
    expect(await levels()).toEqual([2]);
    expect((await getHistory(me.id, { filter: "missions" })).items.every((i) => i.kind !== "level")).toBe(true);

    await setTaskCompleted(task.id, false);
    expect(await levels()).toEqual([]);
  });

  it("records every level of a jump once, even with parallel gains", async () => {
    const me = await createUser();
    const gains = await Promise.all([1, 2, 3].map(() => prisma.$transaction((tx) => addUserXp(tx, me.id, 100))));
    expect(gains.filter((g) => g.leveledUp)).toHaveLength(2);
    await addUserXp(prisma, me.id, 700);

    const rows = await prisma.levelUp.findMany({ where: { userId: me.id }, orderBy: { level: "asc" } });
    expect(rows.map((r) => r.level)).toEqual([2, 3, 4, 5]);
  });

  it("records a reopened team task: its completion leaves and the XP taken back shows", async () => {
    const owner = await createUser({ firstName: "Lucía" });
    const member = await createUser();
    const organization = await prisma.organization.create({ data: { name: "Equipo", slug: `equipo-${Date.now()}` } });
    await prisma.membership.createMany({
      data: [
        { organizationId: organization.id, userId: owner.id, role: "OWNER" },
        { organizationId: organization.id, userId: member.id, role: "MEMBER" },
      ],
    });
    signInAs(owner);
    expect(await createOrgTask(organization.id, { title: "Portada", difficulty: "HARD", assigneeId: member.id })).toEqual({ ok: true });
    const task = await prisma.orgTask.findFirstOrThrow({ where: { organizationId: organization.id } });
    signInAs(member);
    await submitOrgTask(task.id);
    signInAs(owner);
    expect((await approveOrgTask(task.id)).ok).toBe(true);
    const { completedAt } = await prisma.orgTask.findUniqueOrThrow({ where: { id: task.id } });

    expect((await reopenOrgTask(task.id)).ok).toBe(true);

    const { items } = await getHistory(member.id, { filter: "team" });
    expect(items).toEqual([
      expect.objectContaining({
        kind: "reopened",
        title: "Portada",
        difficulty: "HARD",
        xpLost: 50,
        organization: { name: "Equipo", slug: organization.slug },
        completedAt: completedAt!.toISOString(),
        reopenedBy: expect.stringMatching(/^Lucía /),
        reopenedByMe: false,
      }),
    ]);
    expect(historyXp(items[0])).toBe(-50);
    expect((await getHistory(member.id)).items.map((i) => i.kind)).toContain("reopened");
    expect((await getHistory(member.id, { filter: "missions" })).items).toEqual([]);

    const notice = await prisma.notification.findFirstOrThrow({ where: { userId: member.id, type: "ORG_TASK_REOPENED" } });
    expect(notice).toMatchObject({ taskTitle: "Portada", xp: 50, actorName: "Lucía" });
  });

  it("records a manager reopening their own task without notifying them", async () => {
    const owner = await createSignedInUser();
    const organization = await prisma.organization.create({ data: { name: "Solo", slug: `solo-${Date.now()}` } });
    await prisma.membership.create({ data: { organizationId: organization.id, userId: owner.id, role: "OWNER" } });
    await createOrgTask(organization.id, { title: "Mía", difficulty: "EASY", assigneeId: owner.id });
    const task = await prisma.orgTask.findFirstOrThrow({ where: { organizationId: organization.id } });
    expect(await submitOrgTask(task.id)).toMatchObject({ ok: true, status: "COMPLETED" });

    expect((await reopenOrgTask(task.id)).ok).toBe(true);
    expect((await reopenOrgTask(task.id)).ok).toBe(false);

    const { items } = await getHistory(owner.id, { filter: "team" });
    expect(items).toEqual([expect.objectContaining({ kind: "reopened", reopenedByMe: true, xpLost: 10 })]);
    expect(await prisma.notification.count({ where: { userId: owner.id, type: "ORG_TASK_REOPENED" } })).toBe(0);
  });

  it("parses its URL params defensively", () => {
    expect(parseHistoryFilter("team")).toBe("team");
    expect(parseHistoryFilter("nope")).toBe("all");
    expect(parseHistoryFilter(["team"])).toBe("all");
    expect(parseCursor("not a date")).toBeNull();
    expect(parseCursor(undefined)).toBeNull();
  });
});
