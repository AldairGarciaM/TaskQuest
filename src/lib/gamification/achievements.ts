export interface AchievementStats {
  completedCount: number;
  epicCompletedCount: number;
  streak: number;
  level: number;
  /** True once every daily mission of a single day has been rewarded. */
  completedAllDailyMissions: boolean;
  /** Daily missions rewarded so far, on any day. */
  dailyMissionCount: number;
  /** Personal missions completed on or before their due date. */
  onTimeCount: number;
  /** How many different difficulties the user has completed. */
  difficultyCount: number;
  /** Most personal missions completed in a single day. */
  bestDayCount: number;
  teamCompletedCount: number;
}

export interface AchievementDefinition {
  key: string;
  title: string;
  description: string;
  /** Lucide icon name, resolved in the UI. */
  icon:
    | "AlarmClockCheck"
    | "CalendarCheck"
    | "Compass"
    | "Crown"
    | "Flame"
    | "FlameKindling"
    | "Footprints"
    | "Gem"
    | "Handshake"
    | "Landmark"
    | "Medal"
    | "Mountain"
    | "Repeat"
    | "Rocket"
    | "Shield"
    | "Sun"
    | "Swords"
    | "Target"
    | "Trophy"
    | "Zap";
  /** `unlocked` holds the keys the user already has. */
  progress: (stats: AchievementStats, unlocked: ReadonlySet<string>) => { current: number; target: number };
}

const count = (current: number, target: number) => ({ current: Math.min(current, target), target });

const CHALLENGES: AchievementDefinition[] = [
  {
    key: "first-quest",
    title: "Primer paso",
    description: "Completa tu primera misión",
    icon: "Footprints",
    progress: (s) => count(s.completedCount, 1),
  },
  {
    key: "quests-10",
    title: "Constante",
    description: "Completa 10 misiones",
    icon: "Repeat",
    progress: (s) => count(s.completedCount, 10),
  },
  {
    key: "quests-50",
    title: "Imparable",
    description: "Completa 50 misiones",
    icon: "Rocket",
    progress: (s) => count(s.completedCount, 50),
  },
  {
    key: "quests-100",
    title: "Centenario",
    description: "Completa 100 misiones",
    icon: "Medal",
    progress: (s) => count(s.completedCount, 100),
  },
  {
    key: "first-epic",
    title: "Hazaña épica",
    description: "Completa una misión Épica",
    icon: "Crown",
    progress: (s) => count(s.epicCompletedCount, 1),
  },
  {
    key: "streak-3",
    title: "En racha",
    description: "Completa misiones o tareas de equipo 3 días seguidos",
    icon: "Flame",
    progress: (s) => count(s.streak, 3),
  },
  {
    key: "streak-7",
    title: "Semana perfecta",
    description: "Completa misiones o tareas de equipo 7 días seguidos",
    icon: "CalendarCheck",
    progress: (s) => count(s.streak, 7),
  },
  {
    key: "level-5",
    title: "Aventurero",
    description: "Alcanza el nivel 5",
    icon: "Compass",
    progress: (s) => count(s.level, 5),
  },
  {
    key: "level-10",
    title: "Veterano",
    description: "Alcanza el nivel 10",
    icon: "Shield",
    progress: (s) => count(s.level, 10),
  },
  {
    key: "daily-sweep",
    title: "Día redondo",
    description: "Completa todas las misiones diarias de un día",
    icon: "Sun",
    progress: (s) => count(s.completedAllDailyMissions ? 1 : 0, 1),
  },
  {
    key: "epic-10",
    title: "Matadragones",
    description: "Completa 10 misiones Épicas",
    icon: "Swords",
    progress: (s) => count(s.epicCompletedCount, 10),
  },
  {
    key: "streak-30",
    title: "Fuego eterno",
    description: "Completa misiones o tareas de equipo 30 días seguidos",
    icon: "FlameKindling",
    progress: (s) => count(s.streak, 30),
  },
  {
    key: "level-20",
    title: "Leyenda",
    description: "Alcanza el nivel 20",
    icon: "Gem",
    progress: (s) => count(s.level, 20),
  },
  {
    key: "daily-25",
    title: "Cazarrecompensas",
    description: "Completa 25 misiones diarias",
    icon: "Target",
    progress: (s) => count(s.dailyMissionCount, 25),
  },
  {
    key: "on-time-10",
    title: "Reloj suizo",
    description: "Completa 10 misiones en su fecha límite o antes",
    icon: "AlarmClockCheck",
    progress: (s) => count(s.onTimeCount, 10),
  },
  {
    key: "all-difficulties",
    title: "Todoterreno",
    description: "Completa una misión de cada dificultad",
    icon: "Mountain",
    progress: (s) => count(s.difficultyCount, 4),
  },
  {
    key: "day-5",
    title: "Modo turbo",
    description: "Completa 5 misiones en un mismo día",
    icon: "Zap",
    progress: (s) => count(s.bestDayCount, 5),
  },
  {
    key: "team-1",
    title: "Trabajo en equipo",
    description: "Completa tu primera tarea de equipo",
    icon: "Handshake",
    progress: (s) => count(s.teamCompletedCount, 1),
  },
  {
    key: "team-25",
    title: "Pilar del equipo",
    description: "Completa 25 tareas de equipo",
    icon: "Landmark",
    progress: (s) => count(s.teamCompletedCount, 25),
  },
];

/** The last achievement: having all the others. */
export const FINAL_ACHIEVEMENT_KEY = "all-achievements";

export const ACHIEVEMENTS: AchievementDefinition[] = [
  ...CHALLENGES,
  {
    key: FINAL_ACHIEVEMENT_KEY,
    title: "Maestro de TaskQuest",
    description: "Obtén todos los demás logros",
    icon: "Trophy",
    progress: (_, unlocked) => count(CHALLENGES.filter((a) => unlocked.has(a.key)).length, CHALLENGES.length),
  },
];

export const ACHIEVEMENTS_BY_KEY = new Map(ACHIEVEMENTS.map((a) => [a.key, a]));

/** Keys whose requirement is met and that the user doesn't have yet. */
export function newlyUnlocked(stats: AchievementStats, unlocked: ReadonlySet<string>): string[] {
  const owned = new Set(unlocked);
  const keys: string[] = [];
  // The final achievement comes last, so it already sees the ones unlocked in this same pass.
  for (const { key, progress } of ACHIEVEMENTS) {
    if (owned.has(key)) continue;
    const { current, target } = progress(stats, owned);
    if (current < target) continue;
    owned.add(key);
    keys.push(key);
  }
  return keys;
}
