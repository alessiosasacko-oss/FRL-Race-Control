import Image from "next/image";
import TeamLogo from "@/components/teams/TeamLogo";
import { teamLogoThumbnailUrl } from "@/lib/storage/team-logo-image";

export const safeTeamColor = (color: string | null | undefined, fallback = "#6B7280") => (color && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback);

// Rough brush stroke across the card, in team colour, behind the car.
const BRUSH = "M18 34 L60 22 L120 28 L200 16 L290 24 L372 14 L394 30 L380 46 L398 62 L384 80 L392 98 L330 106 L240 96 L150 108 L70 98 L10 104 L24 86 L4 70 L22 54 L2 40 Z";

type StageTeam = { name: string; shortName: string; color: string | null; logoUrl: string | null; carImageUrl?: string | null };

/** The car of a team on a brush stroke in its colour; the logo when no car picture exists yet. */
export default function TeamCarStage({ team, className = "h-36 sm:h-40", badge }: { team: StageTeam; className?: string; badge?: React.ReactNode }) {
  const color = safeTeamColor(team.color);
  const car = team.carImageUrl ? teamLogoThumbnailUrl(team.carImageUrl) : null;
  return (
    <div className={`relative overflow-hidden ${className}`}>
      <svg className="absolute inset-x-2 top-1/2 h-[68%] w-[calc(100%-1rem)] -translate-y-1/2" viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true">
        <path fill={color} d={BRUSH} />
      </svg>
      {car ? (
        <Image src={car} alt={`Auto von ${team.name}`} fill sizes="(max-width: 639px) 100vw, (max-width: 1279px) 50vw, 420px" className="object-contain px-3 py-2 drop-shadow-[0_14px_18px_rgb(0_0_0/0.55)]" />
      ) : (
        <span className="absolute inset-0 grid place-items-center">
          <span className="rounded-[1.25rem] shadow-[0_10px_28px_rgb(0_0_0/0.45)]">
            <TeamLogo logoUrl={team.logoUrl} teamName={team.name} shortName={team.shortName} primaryColor={color} size="hero" />
          </span>
        </span>
      )}
      {badge ? <span className="absolute left-3 top-3">{badge}</span> : null}
    </div>
  );
}
