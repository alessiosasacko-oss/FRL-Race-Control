import Image from "next/image";
import TeamLogo from "@/components/teams/TeamLogo";
import { teamLogoThumbnailUrl } from "@/lib/storage/team-logo-image";

export const safeTeamColor = (color: string | null | undefined, fallback = "#6B7280") => (color && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback);

// Rough brush stroke across the card, in team colour, behind car and logo.
const BRUSH = "M18 34 L60 22 L120 28 L200 16 L290 24 L372 14 L394 30 L380 46 L398 62 L384 80 L392 98 L330 106 L240 96 L150 108 L70 98 L10 104 L24 86 L4 70 L22 54 L2 40 Z";

type StageTeam = { name: string; shortName: string; color: string | null; logoUrl: string | null; carImageUrl?: string | null };

/**
 * Team stage. With a car picture: the team logo on top and the car large
 * across the full width below it, on a soft glow in team colour. Without one:
 * brush stroke in team colour with the team logo.
 */
export default function TeamCarStage({ team, className = "h-36 sm:h-40", badge, unoptimized = false }: { team: StageTeam; className?: string; badge?: React.ReactNode; unoptimized?: boolean }) {
  const color = safeTeamColor(team.color);
  const car = team.carImageUrl ? (unoptimized ? team.carImageUrl : teamLogoThumbnailUrl(team.carImageUrl)) : null;
  if (car) {
    return (
      <div className={`relative isolate overflow-hidden ${className}`}>
        <span aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: `radial-gradient(65% 75% at 50% 70%, ${color}59 0%, ${color}1f 45%, transparent 78%)` }} />
        <span aria-hidden="true" className="absolute bottom-[5%] left-[8%] right-[8%] -z-10 h-[9%] rounded-[50%] bg-black/60 blur-md" />
        {team.logoUrl ? (
          <span className="absolute left-1/2 top-[5%] z-10 block aspect-square h-[26%] -translate-x-1/2">
            <Image src={team.logoUrl} alt={`${team.name} Logo`} fill sizes="96px" className="object-contain drop-shadow-[0_4px_10px_rgb(0_0_0/0.7)]" />
          </span>
        ) : null}
        <span className={`absolute inset-x-1 bottom-[3%] ${team.logoUrl ? "top-[30%]" : "top-[6%]"}`}>
          <Image src={car} alt={`Auto von ${team.name}`} fill unoptimized={unoptimized} sizes="(max-width: 639px) 100vw, (max-width: 1279px) 50vw, 600px" className="object-contain object-bottom drop-shadow-[0_10px_14px_rgb(0_0_0/0.45)]" />
        </span>
        {badge ? <span className="absolute left-3 top-3 z-20">{badge}</span> : null}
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
