import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import LiveNavBadge from "@/components/twitch/LiveNavBadge";

type ActiveNavLinkProps = {
  href: string;
  name: string;
  icon: LucideIcon;
  active: boolean;
  compact?: boolean;
  onNavigate?: () => void;
};

export default function ActiveNavLink({
  href,
  name,
  icon: Icon,
  active,
  compact = false,
  onNavigate,
}: ActiveNavLinkProps) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`group relative flex min-h-11 items-center gap-3 px-3 transition ${
        compact ? "py-1.5 text-[0.8rem]" : "py-2 text-[0.86rem]"
      } ${active ? "nav-link-active font-bold" : "nav-link-idle font-semibold"}`}
    >
      {active ? (
        <span className="absolute inset-y-1.5 left-0 w-[3px] bg-[var(--color-primary)]" />
      ) : null}
      <span
        className={`flex size-7 shrink-0 items-center justify-center transition ${
          active ? "nav-icon-active" : "nav-icon-idle"
        }`}
      >
        <Icon size={compact ? 17 : 18} aria-hidden="true" />
      </span>
      <span className="truncate">{name}</span>
      {href === "/live" ? <LiveNavBadge /> : null}
    </Link>
  );
}
