import type { DailyMissionType } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { currentStreak, dayKey, dueDateToInput } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { levelFromXp } from "@/lib/xp";

import { newlyUnlocked, type AchievementStats } from "./achievements";
import { DAILY_CATALOG, dailyProgress, pickDailyTypes, type CompletionToday } from "./daily";

type Db = Prisma.TransactionClient | typeof prisma;

/** Creates the day's missions for the user unless that day already has some. */
export async function ensureDailyMissions(db: Db, userId: string, day: string) {
  const existing = await db.dailyMission.findMany({ where: { userId, day }, orderBy: { createdAt: "asc" } });
  if (existing.length > 0) return existing;

  await db.dailyMission.createMany({
    data: pickDailyTypes(userId, day).map((type) => ({
      userId,
      day,
      type,
      target: DAILY_CATALOG[type].target,
      xpReward: DAILY_CATALOG[type].xpReward,
    })),
    skipDuplicates: true,
  });
  return db.dailyMission.findMany({ where: { userId, day }, orderBy: { createdAt: "asc" } });
}

async function completionsOn(db: Db, userId: string, day: string, now: Date): Promise<CompletionToday[]> {
  // Any completion on `day` happened within the last 48 hours; filter exactly by day key.
  const since = new Date(now.getTime() - 48 * 60 * 60 * 1000);
  const tasks = await db.task.findMany({
    where: { userId, status: "COMPLETED", completedAt: { gte: since } },
    select: { difficulty: true, dueDate: true, completedAt: true },
  });
  return tasks
    .map((task) => ({
      difficulty: task.difficulty,
      dueDate: task.dueDate ? dueDateToInput(task.dueDate) : null,
      completedDay: dayKey(task.completedAt!),
    }))
    .filter((completion) => completion.completedDay === day);
}

export interface DailyMissionView {
  type: DailyMissionType;
  title: string;
  description: string;
  target: number;
  progress: number;
  xpReward: number;
  rewarded: boolean;
}

export async function getDailyMissions(db: Db, userId: string, now = new Date()): Promise<DailyMissionView[]> {
  const day = dayKey(now);
  const [missions, completions] = await Promise.all([
    ensureDailyMissions(db, userId, day),
    completionsOn(db, userId, day, now),
  ]);
  return missions.map((mission) => {
    const definition = DAILY_CATALOG[mission.type];
    return {
      type: mission.type,
      title: definition.title,
      description: definition.description(mission.target),
      target: mission.target,
      progress: Math.min(dailyProgress(mission.type, completions), mission.target),
      xpReward: mission.xpReward,
      rewarded: mission.rewardedAt !== null,
    };
  });
}

export interface DailySyncResult {
  /** Net XP change: rewards granted minus rewards taken back. */
  xpDelta: number;
  rewarded: { title: string; xpReward: number }[];
}

/**
 * Grants today's missions that reached their target and takes back the ones that
 * dropped below it (e.g. a task was marked as pending again), so XP can't be farmed.
 * Conditional updates make each reward apply at most once.
 */
export async function syncDailyMissions(db: Db, userId: string, now = new Date()): Promise<DailySyncResult> {
  const day = dayKey(now);
  const [missions, completions] = await Promise.all([
    ensureDailyMissions(db, userId, day),
    completionsOn(db, userId, day, now),
  ]);

  const result: DailySyncResult = { xpDelta: 0, rewarded: [] };
  for (const mission of missions) {
    const reached = dailyProgress(mission.type, completions) >= mission.target;

    if (reached && !mission.rewardedAt) {
      const { count } = await db.dailyMission.updateMany({
        where: { id: mission.id, rewardedAt: null },
        data: { rewardedAt: now },
      });
      if (count === 1) {
        result.xpDelta += mission.xpReward;
        result.rewarded.push({ title: DAILY_CATALOG[mission.type].title, xpReward: mission.xpReward });
      }
    } else if (!reached && mission.rewardedAt) {
      const { count } = await db.dailyMission.updateMany({
        where: { id: mission.id, rewardedAt: { not: null } },
        data: { rewardedAt: null },
      });
      if (count === 1) result.xpDelta -= mission.xpReward;
    }
  }
  return result;
}

/**
 * When the user did each thing that keeps their streak alive: personal missions and team tasks.
 * A reviewed team task counts once approved, on the day it was submitted, so a slow review
 * doesn't cost the member that day. Team tasks don't count toward daily missions.
 */
export async function getStreakDates(db: Db, userId: string): Promise<Date[]> {
  const [tasks, orgTasks] = await Promise.all([
    db.task.findMany({
      where: { userId, status: "COMPLETED", completedAt: { not: null } },
      select: { completedAt: true },
    }),
    db.orgTask.findMany({
      where: { completedById: userId, status: "COMPLETED", completedAt: { not: null } },
      select: { submittedAt: true, completedAt: true },
    }),
  ]);
  return [...tasks.map((t) => t.completedAt!), ...orgTasks.map((t) => t.submittedAt ?? t.completedAt!)];
}

async function getAchievementStats(db: Db, userId: string, level: number, now: Date): Promise<AchievementStats> {
  const [tasks, streakDates, missions, teamCompletedCount] = await Promise.all([
    db.task.findMany({
      where: { userId, status: "COMPLETED" },
      select: { difficulty: true, dueDate: true, completedAt: true },
    }),
    getStreakDates(db, userId),
    db.dailyMission.findMany({
      where: { userId, OR: [{ day: dayKey(now) }, { rewardedAt: { not: null } }] },
      select: { day: true, rewardedAt: true },
    }),
    db.orgTask.count({ where: { completedById: userId, status: "COMPLETED" } }),
  ]);

  const today = missions.filter((mission) => mission.day === dayKey(now));
  const perDay = new Map<string, number>();
  let onTimeCount = 0;
  for (const { completedAt, dueDate } of tasks) {
    if (!completedAt) continue;
    const day = dayKey(completedAt);
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
    if (dueDate && day <= dueDateToInput(dueDate)) onTimeCount++;
  }

  return {
    completedCount: tasks.length,
    epicCompletedCount: tasks.filter((task) => task.difficulty === "EPIC").length,
    streak: currentStreak(streakDates, now),
    level,
    completedAllDailyMissions: today.length > 0 && today.every((mission) => mission.rewardedAt !== null),
    dailyMissionCount: missions.filter((mission) => mission.rewardedAt !== null).length,
    onTimeCount,
    difficultyCount: new Set(tasks.map((task) => task.difficulty)).size,
    bestDayCount: Math.max(0, ...perDay.values()),
    teamCompletedCount,
  };
}

/**
 * Unlocks every achievement whose requirement is now met and returns the user's standing.
 * Achievements are never taken back.
 */
export async function syncAchievements(db: Db, userId: string, level: number, now = new Date()) {
  const [rows, stats] = await Promise.all([
    db.userAchievement.findMany({ where: { userId }, select: { key: true, unlockedAt: true } }),
    getAchievementStats(db, userId, level, now),
  ]);
  const unlockedAt = new Map(rows.map((a) => [a.key, a.unlockedAt]));
  const newKeys = newlyUnlocked(stats, new Set(unlockedAt.keys()));

  if (newKeys.length > 0) {
    await db.userAchievement.createMany({
      data: newKeys.map((key) => ({ userId, key, unlockedAt: now })),
      skipDuplicates: true,
    });
    for (const key of newKeys) unlockedAt.set(key, now);
  }
  return { stats, unlockedAt, newKeys };
}

/** Same, when only the newly unlocked keys matter. */
export async function unlockAchievements(db: Db, userId: string, level: number, now = new Date()) {
  return (await syncAchievements(db, userId, level, now)).newKeys;
}

/**
 * Adds (or with a negative delta, takes back) XP, never below 0, recomputes the level and records
 * the levels gained. Levels lost leave the history, like the XP that paid for them.
 */
export async function addUserXp(db: Db, userId: string, delta: number, now = new Date()) {
  // The increment locks the row, so the level it returns is current even with parallel completions.
  const { xp, level: previous } = await db.user.update({
    where: { id: userId },
    data: { xp: { increment: delta } },
    select: { xp: true, level: true },
  });
  const safeXp = Math.max(0, xp);
  const level = levelFromXp(safeXp);
  await db.user.update({ where: { id: userId }, data: { xp: safeXp, level } });

  if (level > previous) {
    await db.levelUp.createMany({
      data: Array.from({ length: level - previous }, (_, i) => ({ userId, level: previous + 1 + i, reachedAt: now })),
      skipDuplicates: true,
    });
  } else if (level < previous) {
    await db.levelUp.deleteMany({ where: { userId, level: { gt: level } } });
  }
  return { xp: safeXp, level, leveledUp: level > previous };
}
