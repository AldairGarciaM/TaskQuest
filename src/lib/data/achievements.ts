import { ACHIEVEMENTS, type AchievementDefinition } from "@/lib/gamification/achievements";
import { syncAchievements } from "@/lib/gamification/server";
import { prisma } from "@/lib/prisma";

export interface AchievementView extends Pick<AchievementDefinition, "key" | "title" | "description" | "icon"> {
  unlockedAt: string | null;
  current: number;
  target: number;
}

/** Also unlocks what's already earned, so achievements added to the catalog later don't wait for the next task. */
export async function getAchievements(userId: string): Promise<AchievementView[]> {
  const { level } = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { level: true } });
  const { stats, unlockedAt } = await syncAchievements(prisma, userId, level);
  const unlocked = new Set(unlockedAt.keys());

  return ACHIEVEMENTS.map(({ key, title, description, icon, progress }) => {
    const { current, target } = progress(stats, unlocked);
    const date = unlockedAt.get(key)?.toISOString() ?? null;
    // Unlocked achievements stay complete even if a task was later marked as pending.
    return { key, title, description, icon, unlockedAt: date, current: date ? target : current, target };
  });
}
