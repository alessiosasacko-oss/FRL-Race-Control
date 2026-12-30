import type { NextConfig } from "next";

const supabaseHostname = (() => {
  try {
    return process.env.SUPABASE_URL
      ? new URL(process.env.SUPABASE_URL).hostname
      : null;
  } catch {
    return null;
  }
})();

const nextConfig: NextConfig = {
  serverExternalPackages: ["discord.js"],
  // Preview and background/server-action graphics use the same bundled fonts.
  outputFileTracingIncludes: {
    "/*": ["./assets/graphics/fonts/**/*"],
    // RLT-theme graphics read the theme folder, flags and the FRL logo from disk.
    "/api/admin/results/rlt": ["./assets/rlt-themes/**/*", "./assets/rlt-fonts/**/*", "./assets/rlt-league-logos/**/*", "./public/flags/**/*"],
  },
  logging: {
    incomingRequests: {
      ignore: [
        /\/api\/auth\/callback\//,
        /\/api\/mobile\/v1\/auth\/discord\/callback/,
      ],
    },
  },
  // Apple Passwords / browsers jump straight to "change password" via this well-known address.
  async redirects() {
    return [{ source: "/.well-known/change-password", destination: "/settings#anmeldung", permanent: false }];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.discordapp.com",
      },
      // Supabase storage works even when SUPABASE_URL is only known at runtime (container builds).
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      ...(supabaseHostname
        ? [{
            protocol: "https" as const,
            hostname: supabaseHostname,
            pathname: "/storage/v1/object/public/**",
          }]
        : []),
    ],
  },
};

export default nextConfig;
