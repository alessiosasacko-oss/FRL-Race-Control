import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import ReplayTourButton from "@/components/onboarding/ReplayTourButton";
import { guideIcons } from "@/components/onboarding/guide-icons";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { buildGuide, roleSummary, TOUR_ONLY_STEPS } from "@/lib/onboarding/guide";

export const metadata = { title: "Anleitung" };

export default async function AnleitungPage() {
  const user = await requireAuthenticatedUser();
  const sections = buildGuide(user.roles).filter((step) => !TOUR_ONLY_STEPS.has(step.id));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Anleitung"
        eyebrow={`Für deine Rolle: ${roleSummary(user.roles)}`}
        icon={BookOpen}
        subtitle="Was du in der FRL Race Control machen kannst. Du siehst hier nur, was deine Discord-Rollen auch freigeben."
      >
        <ReplayTourButton />
      </PageHeader>

      <div className="grid gap-4 md:grid-cols-2">
        {sections.map((section) => {
          const Icon = guideIcons[section.icon];
          return (
            <section
              key={section.id}
              className="flex flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)] p-5 sm:p-6"
            >
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--color-primary)_16%,transparent)] text-[var(--color-primary)]">
                  <Icon size={21} />
                </span>
                <h2 className="text-lg font-black text-white">{section.title}</h2>
              </div>
              <p className="mt-3 text-sm leading-6 text-slate-300">{section.text}</p>
              <ul className="mt-4 space-y-2">
                {section.points.map((point) => (
                  <li key={point} className="flex gap-3 text-sm leading-6 text-slate-400">
                    <span aria-hidden="true" className="mt-[0.6rem] h-0.5 w-3 shrink-0 rounded-full bg-[var(--color-primary)]" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
              {section.href ? (
                <Link
                  href={section.href}
                  className="mt-auto inline-flex min-h-11 items-center gap-2 self-start pt-4 text-sm font-bold text-white transition hover:text-[var(--color-primary)]"
                >
                  {section.hrefLabel ?? "Öffnen"}
                  <ArrowRight size={16} />
                </Link>
              ) : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}
