import Image from "next/image";

const sizes = {
  sm: { width: 72, height: 40, className: "h-10 w-[4.5rem]" },
  md: { width: 112, height: 56, className: "h-14 w-28" },
  lg: { width: 176, height: 88, className: "h-[5.5rem] w-44" },
} as const;

function initials(name: string): string {
  return name.trim().split(/\s+/).map((part) => part[0]).join("").slice(0, 3).toUpperCase() || "SP";
}

/**
 * Sponsor picture on a light plate, so dark and light logos both stay readable.
 * Without a picture it shows the sponsor's initials.
 */
export default function SponsorLogo({ logoUrl, name, size = "md", className = "" }: { logoUrl?: string | null; name: string; size?: keyof typeof sizes; className?: string }) {
  const variant = sizes[size];
  return (
    <span className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/90 p-1.5 ${variant.className} ${className}`}>
      {logoUrl ? (
        <Image src={logoUrl} alt={`Logo ${name}`} width={variant.width} height={variant.height} className="h-full w-full object-contain" />
      ) : (
        <span className="text-sm font-black tracking-wide text-slate-500" aria-hidden="true">{initials(name)}</span>
      )}
    </span>
  );
}
