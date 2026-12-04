import {
  BarChart3,
  Bell,
  Calendar,
  CircleCheckBig,
  Flag,
  Home,
  Landmark,
  ShieldCheck,
  Smartphone,
  Trophy,
  Upload,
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
  wallet: Landmark,
  upload: Upload,
  shield: ShieldCheck,
  smartphone: Smartphone,
  bell: Bell,
  check: CircleCheckBig,
};
