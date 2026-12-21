import {
  Bell,
  Bot,
  Calendar,
  CalendarRange,
  ChartNoAxesCombined,
  Clock3,
  Cog,
  Flag,
  Home,
  Layers3,
  Megaphone,
  Landmark,
  ArrowRightLeft,
  Construction,
  Handshake,
  Map,
  Palette,
  Radio,
  Gauge,
  Swords,
  Settings2,
  Sparkles,
  Trophy,
  Archive,
  BarChart3,
  UserCog,
  Users,
} from "lucide-react";
import { Permission } from "@/lib/auth/permissions";

export const driverNavigationItems = [
  { name: "Dashboard", href: "/dashboard", icon: Home, permission: Permission.ViewRaceControl },
  { name: "Kalender", href: "/calendar", icon: Calendar, permission: Permission.ViewMasterData },
  { name: "Meisterschaft", href: "/championship", icon: Trophy, permission: Permission.ViewChampionship },
  { name: "Ergebnisse", href: "/results", icon: ChartNoAxesCombined, permission: Permission.ViewChampionship },
  { name: "Live", href: "/live", icon: Radio, permission: Permission.ViewRaceControl },
  { name: "Head-to-Head", href: "/vergleich", icon: Swords, permission: Permission.ViewRaceControl },
  { name: "Benachrichtigungen", href: "/notifications", icon: Bell, permission: Permission.ViewRaceControl },
] as const;

export const leagueNavigationItems = [
  { name: "Fahrer", href: "/drivers", icon: Users, permission: Permission.ViewMasterData },
  { name: "Teams", href: "/teams", icon: Flag, permission: Permission.ViewMasterData },
  { name: "Statistiken", href: "/statistiken", icon: BarChart3, permission: Permission.ViewChampionship },
  { name: "Saisonarchiv", href: "/saisonarchiv", icon: Archive, permission: Permission.ViewChampionship },
  { name: "Finanzen", href: "/finance", icon: Landmark, permission: Permission.ViewFinance },
] as const;

/** In the Race Control group; drivers without admin rights see only this item there. */
export const recorderNavigationItem = { name: "FRL Recorder", href: "/recorder", icon: Gauge, permission: Permission.ViewRaceControl } as const;

export const administrationNavigationItems = [
  { name: "Übersicht", href: "/admin", icon: Settings2, permission: Permission.ManageAdministration },
  {
    name: "Ligen & Rennzeiten",
    href: "/admin/leagues",
    icon: Clock3,
    permission: Permission.ManageMasterData,
  },
  { name: "Saisons", href: "/admin/seasons", icon: Layers3, permission: Permission.ManageMasterData },
  { name: "Rennen", href: "/admin/races", icon: CalendarRange, permission: Permission.ManageMasterData },
  { name: "Ergebnis-Center", href: "/admin/results", icon: ChartNoAxesCombined, permission: Permission.ManageResults },
  recorderNavigationItem,
  { name: "Archiv (alte Saisons)", href: "/admin/archiv", icon: Archive, permission: Permission.ManageResults },
  { name: "FRL Wrapped", href: "/admin/wrapped", icon: Sparkles, permission: Permission.ManageResults },
  { name: "Finanzsystem", href: "/admin/finance", icon: Landmark, permission: Permission.ManageFinance },
  { name: "Transfermarkt", href: "/admin/transfers", icon: ArrowRightLeft, permission: Permission.ManageFinance },
  { name: "Sponsoren", href: "/admin/sponsoren", icon: Handshake, permission: Permission.ManageFinance },
  { name: "Wartungsmodus", href: "/admin/wartung", icon: Construction, permission: Permission.ManageMaintenance },
  { name: "Fahrer", href: "/admin/drivers", icon: UserCog, permission: Permission.ManageMasterData },
  { name: "Benutzer & Rollen", href: "/admin/users", icon: Users, permission: Permission.ManageUsers },
  { name: "Kommunikation", href: "/admin/announcements", icon: Megaphone, permission: Permission.ManageAdministration },
  { name: "Automationen", href: "/admin/automation", icon: Bot, permission: Permission.ManageAutomation },
  { name: "Design & Branding", href: "/admin/design", icon: Palette, permission: Permission.ManageBranding },
  { name: "Strecken", href: "/admin/tracks", icon: Map, permission: Permission.ManageMasterData },
  { name: "Einstellungen", href: "/settings", icon: Cog, permission: Permission.ViewRaceControl },
] as const;

export const mainNavigationItems = [
  ...driverNavigationItems,
  ...leagueNavigationItems,
] as const;

export const mobilePrimaryItems = [
  driverNavigationItems[0],
  driverNavigationItems[1],
  driverNavigationItems[2],
  driverNavigationItems[3],
] as const;
