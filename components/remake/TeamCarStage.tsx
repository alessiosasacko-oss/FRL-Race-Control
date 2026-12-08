import Image from "next/image";
import TeamLogo from "@/components/teams/TeamLogo";
import { teamLogoThumbnailUrl } from "@/lib/storage/team-logo-image";

export const safeTeamColor = (color: string | null | undefined, fallback = "#6B7280") => (color && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback);

// Rough brush stroke across the card, in team colour, behind car and logo.
const BRUSH = "M18 34 L60 22 L120 28 L200 16 L290 24 L372 14 L394 30 L380 46 L398 62 L384 80 L392 98 L330 106 L240 96 L150 108 L70 98 L10 104 L24 86 L4 70 L22 54 L2 40 Z";

type StageTeam = { name: string; shortName: string; color: string | null; logoUrl: string | null; carImageUrl?: string | null };

/**
 * Team stage. With a car picture: the car large on a soft glow in team colour
 * (the logo sits next to the team name below). Without one: brush stroke in
 * team colour with the team logo.
 */
export default function TeamCarStage({ team, className = "h-36 sm:h-40", badge, unoptimized = false }: { team: StageTeam; className?: string; badge?: React.ReactNode; unoptimized?: boolean }) {
  const color = safeTeamColor(team.color);
  const car = team.carImageUrl ? (unoptimized ? team.carImageUrl : teamLogoThumbnailUrl(team.carImageUrl)) : null;
  if (car) {
    return (
      <div className={`relative isolate overflow-hidden ${className}`}>
        <span aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: `radial-gradient(60% 70% at 50% 62%, ${color}55 0%, ${color}1f 45%, transparent 75%)` }} />
        <span aria-hidden="true" className="absolute bottom-[9%] left-[12%] right-[12%] -z-10 h-[10%] rounded-[50%] bg-black/60 blur-md" />
        <Image src={car} alt={`Auto von ${team.name}`} fill unoptimized={unoptimized} sizes="(max-width: 639px) 100vw, (max-width: 1279px) 50vw, 560px" className="object-contain px-3 py-2 drop-shadow-[0_10px_14px_rgb(0_0_0/0.45)]" />
        {badge ? <span className="absolute left-3 top-3">{badge}</span> : null}
      </div>
    );
  }
  return (
    <div className={`relative isolate overflow-hidden ${className}`}>
      <svg className="absolute inset-x-2 top-1/2 -z-10 h-[62%] w-[calc(100%-1rem)] -translate-y-1/2" viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true">
        <path fill={color} d={BRUSH} />
      </svg>
      <span className="absolute inset-0 grid place-items-center">
        {team.logoUrl ? (
          <span className="relative block aspect-square h-[58%]">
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
