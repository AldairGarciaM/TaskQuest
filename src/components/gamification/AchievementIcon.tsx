import {
  AlarmClockCheck,
  CalendarCheck,
  Compass,
  Crown,
  Flame,
  FlameKindling,
  Footprints,
  Gem,
  Handshake,
  Landmark,
  Medal,
  Mountain,
  Repeat,
  Rocket,
  Shield,
  Sun,
  Swords,
  Target,
  Trophy,
  Zap,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";

import type { AchievementDefinition } from "@/lib/gamification/achievements";

const ICONS: Record<AchievementDefinition["icon"], LucideIcon> = {
  AlarmClockCheck,
  CalendarCheck,
  Compass,
  Crown,
  Flame,
  FlameKindling,
  Footprints,
  Gem,
  Handshake,
  Landmark,
  Medal,
  Mountain,
  Repeat,
  Rocket,
  Shield,
  Sun,
  Swords,
  Target,
  Trophy,
  Zap,
};

export default function AchievementIcon({
  name,
  ...props
}: { name: AchievementDefinition["icon"] } & LucideProps) {
  const Icon = ICONS[name];
  return <Icon aria-hidden {...props} />;
}
