import {
  BarChart3,
  Bell,
  Calendar,
  CircleCheckBig,
  Flag,
  Home,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { GuideIcon } from "@/lib/onboarding/guide";

export const guideIcons: Record<GuideIcon, LucideIcon> = {
  flag: Flag,
  home: Home,
  calendar: Calendar,
  trophy: Trophy,
  chart: BarChart3,
  users: Users,
  bell: Bell,
  check: CircleCheckBig,
};
