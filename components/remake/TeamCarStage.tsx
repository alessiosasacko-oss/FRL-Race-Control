import Image from "next/image";
import TeamLogo from "@/components/teams/TeamLogo";
import { teamLogoThumbnailUrl } from "@/lib/storage/team-logo-image";

export const safeTeamColor = (color: string | null | undefined, fallback = "#6B7280") => (color && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback);

// Rough brush stroke across the card, in team colour, behind car and logo.
const BRUSH = "M18 34 L60 22 L120 28 L200 16 L290 24 L372 14 L394 30 L380 46 L398 62 L384 80 L392 98 L330 106 L240 96 L150 108 L70 98 L10 104 L24 86 L4 70 L22 54 L2 40 Z";

type StageTeam = { name: string; shortName: string; color: string | null; logoUrl: string | null; carImageUrl?: string | null };

/**
 * Team stage: brush stroke in team colour, the car picture large in the
 * background and the team logo in front. Without a car only brush and logo.
 */
export default function TeamCarStage({ team, className = "h-36 sm:h-40", badge, unoptimized = false }: { team: StageTeam; className?: string; badge?: React.ReactNode; unoptimized?: boolean }) {
  const color = safeTeamColor(team.color);
  const car = team.carImageUrl ? (unoptimized ? team.carImageUrl : teamLogoThumbnailUrl(team.carImageUrl)) : null;
  return (
    <div className={`relative isolate overflow-hidden ${className}`}>
      <svg className="absolute inset-x-2 top-1/2 -z-10 h-[62%] w-[calc(100%-1rem)] -translate-y-1/2" viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true">
        <path fill={color} d={BRUSH} />
      </svg>
      {car ? (
        <Image src={car} alt={`Auto von ${team.name}`} fill unoptimized={unoptimized} sizes="(max-width: 639px) 100vw, (max-width: 1279px) 50vw, 520px" className="object-contain px-2 py-1 drop-shadow-[0_14px_18px_rgb(0_0_0/0.5)]" />
      ) : null}
      <span className="absolute inset-0 grid place-items-center">
        {team.logoUrl ? (
          <span className={`relative block ${car ? "h-[42%]" : "h-[58%]"} aspect-square`}>
            <Image src={team.logoUrl} alt={`${team.name} Logo`} fill sizes="160px" className="object-contain drop-shadow-[0_6px_14px_rgb(0_0_0/0.65)]" />
          </span>
        ) : (
          <TeamLogo teamName={team.name} shortName={team.shortName} primaryColor={color} size="hero" className="shadow-[0_10px_28px_rgb(0_0_0/0.45)]" />
        )}
      </span>
      {badge ? <span className="absolute left-3 top-3">{badge}</span> : null}
    </div>
  );
}
