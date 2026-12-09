"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { CSSProperties } from "react";
import AppBackground from "@/components/design/AppBackground";
import type { DesignThemeConfig, ThemeMode } from "@/lib/design/theme";
import { themeCssVariables } from "@/lib/design/presentation";
import { NEU_THEME_VARIABLES, REMAKE_OWN_COLORS, type AppDesign } from "@/lib/design/app-design";
import { appSpecialInfo, type AppSpecial } from "@/lib/design/app-look";
import SpecialEffects from "@/components/design/SpecialEffects";

type ThemeStyle = CSSProperties & Record<`--${string}`, string>;

export default function ThemeSurface({
  config,
  mode,
  children,
  scope = "PROTECTED_APP",
  design = "klassisch",
  special = null,
}: {
  config: DesignThemeConfig;
  mode: ThemeMode;
  children: React.ReactNode;
  scope?: "PROTECTED_APP" | "LOGIN" | "PUBLIC";
  /** "remake" lays the new look over the theme; "klassisch" leaves everything as configured. */
  design?: AppDesign;
  /** Special design published for everyone (Christmas …): colours and a light effect on top. */
  special?: Exclude<AppSpecial, "NONE"> | null;
}) {
  const pathname = usePathname();
  const [systemMode, setSystemMode] = useState<"DARK" | "LIGHT">("DARK");

  useEffect(() => {
    if (mode !== "SYSTEM") return;
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const update = (event: MediaQueryListEvent) =>
      setSystemMode(event.matches ? "LIGHT" : "DARK");
    const initialUpdate = window.setTimeout(
      () => setSystemMode(media.matches ? "LIGHT" : "DARK"),
      0,
    );
    media.addEventListener("change", update);
    return () => {
      window.clearTimeout(initialUpdate);
      media.removeEventListener("change", update);
    };
  }, [mode]);

  const rootRef = useRef<HTMLDivElement>(null);
  const neu = design === "remake";
  // Classic resolves "system" in the browser; the remake does it in CSS (prefers-color-scheme), so there is no flash.
  const resolvedMode = mode === "SYSTEM" ? systemMode : mode;
  const modeAttribute = neu && mode === "SYSTEM" ? "system" : resolvedMode.toLowerCase();
  const backgroundEnabled = neu ? false : scope === "PROTECTED_APP"
    ? config.backgroundSettings.scopes.includes("PROTECTED_APP") || (pathname === "/dashboard" && config.backgroundSettings.scopes.includes("DASHBOARD"))
    : config.backgroundSettings.scopes.includes(scope);

  const style = useMemo<ThemeStyle>(() => {
    const settings = config.componentSettings;
    const baseFont =
      settings.baseFont === "HUMANIST"
        ? '"Segoe UI", Candara, Calibri, system-ui, sans-serif'
        : settings.baseFont === "SYSTEM"
          ? 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
          : 'var(--font-inter), Inter, "Segoe UI", ui-sans-serif, system-ui, sans-serif';
    const headingFont =
      settings.headingFont === "CONDENSED"
        ? 'var(--font-inter), Inter, "Arial Narrow", sans-serif'
        : settings.headingFont === "TECHNICAL"
          ? 'Bahnschrift, Inter, "Segoe UI", sans-serif'
          : baseFont;
    const numberFont =
      settings.numberFont === "TABULAR"
        ? 'var(--font-inter), Inter, Bahnschrift, "Segoe UI", sans-serif'
        : settings.numberFont === "SYSTEM_MONO"
          ? 'ui-monospace, SFMono-Regular, Menlo, monospace'
          : '"Cascadia Code", Consolas, ui-monospace, monospace';
    const radius =
      settings.radius === "SHARP"
        ? "0.25rem"
        : settings.radius === "SOFT"
          ? "0.875rem"
          : "1.25rem";
    const shadow =
      settings.shadow === "NONE"
        ? "none"
        : settings.shadow === "SUBTLE"
          ? "0 1px 0 rgb(255 255 255 / 0.03) inset, 0 10px 26px rgb(0 0 0 / 0.25)"
          : settings.shadow === "STRONG"
            ? "0 30px 90px rgb(0 0 0 / 0.45)"
            : "0 1px 0 rgb(255 255 255 / 0.035) inset, 0 18px 40px rgb(0 0 0 / 0.35)";
    const glow =
      settings.glow === "NONE"
        ? "0%"
        : settings.glow === "STRONG"
          ? "34%"
          : "16%";
    const density =
      settings.density === "COMPACT"
        ? "0.86"
        : settings.density === "COMFORTABLE"
          ? "1.14"
          : "1";
    const tokens = themeCssVariables(config, neu ? "DARK" : resolvedMode);
    if (neu) for (const key of REMAKE_OWN_COLORS) delete tokens[key];
    return {
      ...tokens,
      "--radius-card": radius,
      ...(neu ? {} : { "--shadow-card": shadow }),
      "--glow-strength": glow,
      "--spacing-density": density,
      "--heading-weight": settings.headingWeight,
      "--number-weight": settings.numberWeight,
      "--texture-intensity": `${settings.textureIntensity}%`,
      "--font-app": baseFont,
      "--font-heading": headingFont,
      "--font-number": numberFont,
      ...(neu ? NEU_THEME_VARIABLES : {}),
      ...(special ? { "--color-primary": appSpecialInfo[special].primary, "--color-secondary": appSpecialInfo[special].secondary, "--special-hero": appSpecialInfo[special].hero, "--special-primary": appSpecialInfo[special].primary } : {}),
    };
  }, [config, resolvedMode, neu, special]);

  // Browser bar / iPhone status bar in the app's background colour (also when the device switches light ↔ dark).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => {
      const background = getComputedStyle(root).getPropertyValue("--color-background").trim();
      if (!background) return;
      document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute("content", background));
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [design, mode, special, resolvedMode]);

  return (
    <div
      ref={rootRef}
      className="theme-root relative isolate min-h-screen overflow-x-clip"
      data-design={design}
      data-special={special ? special.toLowerCase() : undefined}
      data-theme-mode={modeAttribute}
      data-density={config.componentSettings.density.toLowerCase()}
      data-texture={config.componentSettings.texture.toLowerCase()}
      data-texture-scope={config.componentSettings.textureScope.toLowerCase()}
      data-card-background={config.componentSettings.cardBackground.toLowerCase()}
      data-card-contrast={config.componentSettings.cardContrast.toLowerCase()}
      data-border-style={config.componentSettings.borderStyle.toLowerCase()}
      data-hero-style={config.componentSettings.heroStyle.toLowerCase()}
      data-typography-density={config.componentSettings.typographyDensity.toLowerCase()}
      data-uppercase-headings={config.componentSettings.uppercaseHeadings ? "true" : "false"}
      data-code-spacing={config.componentSettings.codeLetterSpacing.toLowerCase()}
      data-sidebar-width={config.navigationSettings.sidebarWidth.toLowerCase()}
      data-sidebar-collapsible={config.navigationSettings.collapsible ? "true" : "false"}
      data-navigation-groups={config.navigationSettings.grouped ? "visible" : "compact"}
      data-navigation-active={config.navigationSettings.activeStyle.toLowerCase()}
      data-logo-size={config.navigationSettings.logoSize.toLowerCase()}
      data-mobile-navigation={config.navigationSettings.mobileBottomNavigation ? "visible" : "hidden"}
      data-background-active={backgroundEnabled ? "true" : "false"}
      data-background-type={config.backgroundSettings.type.toLowerCase()}
      data-background-glass={backgroundEnabled && config.backgroundSettings.glassSurfaces ? "true" : "false"}
      data-navigation-emphasis={backgroundEnabled && config.backgroundSettings.navigationEmphasis ? "true" : "false"}
      style={style}
    >
      {backgroundEnabled ? <AppBackground settings={config.backgroundSettings} mode={resolvedMode} /> : null}
      {special ? <SpecialEffects special={special} /> : null}
      <div className="relative z-10 min-h-screen">{children}</div>
    </div>
  );
}
