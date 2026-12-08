import NextAuth from "next-auth";
import Discord from "next-auth/providers/discord";
import Twitch from "next-auth/providers/twitch";
import { z } from "zod";
import { canonicalPrismaAdapter } from "@/lib/auth/adapter";
import { authLogger } from "@/lib/auth/logging";
import { safeAuthErrorDetails } from "@/lib/auth/logging-details";
import { getPrismaClient } from "@/lib/db/prisma";
import { logger } from "@/lib/observability/logger";

const discordProfileSchema = z.object({
  id: z.string(),
  username: z.string().max(64),
  global_name: z.string().max(160).nullable().optional(),
  avatar: z.string().nullable().optional(),
  email: z.string().max(320).nullable().optional(),
});

export const { auth, handlers, signIn, signOut } = NextAuth({
  adapter: canonicalPrismaAdapter(),
  logger: authLogger,
  providers: [
    Discord({ issuer: "https://discord.com" }),
    // Same Twitch app as the live page. Only for accounts that already came in through Discord (see signIn).
    ...(process.env.TWITCH_CLIENT_ID?.trim() && process.env.TWITCH_CLIENT_SECRET?.trim()
      ? [Twitch({ clientId: process.env.TWITCH_CLIENT_ID.trim(), clientSecret: process.env.TWITCH_CLIENT_SECRET.trim() })]
      : []),
  ],
  session: {
    strategy: "database",
    maxAge: 30 * 24 * 60 * 60,
    updateAge: 24 * 60 * 60,
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  events: {
    // "Twitch verbinden": the proven channel goes onto the driver profile straight away.
    async linkAccount({ user, account, profile }) {
      if (account.provider !== "twitch") return;
      const userId = Number(user.id);
      if (!Number.isInteger(userId)) return;
      const { applyVerifiedTwitchChannel } = await import("@/lib/twitch/account-link");
      await applyVerifiedTwitchChannel(userId, account.providerAccountId, profile?.name ?? null);
    },
    // After every Discord login: create/place the driver profile from the Discord roles.
    async signIn({ user, account, profile }) {
      if (account?.provider !== "discord" && account?.provider !== "twitch") return;
      const userId = Number(user.id);
      if (!Number.isInteger(userId)) return;
      const run = async () => {
        if (account.provider === "twitch") {
          const { applyVerifiedTwitchChannel } = await import("@/lib/twitch/account-link");
          await applyVerifiedTwitchChannel(userId, account.providerAccountId, typeof profile?.preferred_username === "string" ? profile.preferred_username : null);
        }
        const { syncMemberOnLogin } = await import("@/lib/discord/member-sync");
        await syncMemberOnLogin(userId);
      };
      try {
        const { after } = await import("next/server");
        after(run);
      } catch {
        await run();
      }
    },
  },
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider === "twitch") {
        // Twitch never creates an account: it either signs in an account that linked Twitch before,
        // or gets linked to the account that is signed in right now ("Twitch verbinden" in Einstellungen).
        const prisma = getPrismaClient();
        const linked = await prisma.account.findUnique({
          where: { provider_providerAccountId: { provider: "twitch", providerAccountId: account.providerAccountId } },
          select: { user: { select: { active: true, lockedAt: true, roles: true, discordVerifiedAt: true } } },
        });
        if (linked) {
          const ok = linked.user.active && !linked.user.lockedAt && linked.user.roles.length > 0 && linked.user.discordVerifiedAt;
          return ok ? true : "/login?error=konto-gesperrt";
        }
        const { sessionUserIdFromCookie } = await import("@/lib/twitch/account-link");
        return (await sessionUserIdFromCookie()) ? true : "/login?error=twitch-nicht-verknuepft";
      }
      if (account?.provider !== "discord") return true;
      const parsedProfile = discordProfileSchema.safeParse(profile);
      const userId = Number(user.id);
      if (!parsedProfile.success || !Number.isInteger(userId)) return true;

      try {
        const discordProfile = parsedProfile.data;
        // Once the user set an own e-mail or a password, that address is the login – Discord must not change it.
        const ownLogin = await getPrismaClient().user.findUnique({
          where: { id: userId },
          select: { emailChangedAt: true, passwordHash: true },
        });
        const keepEmail = Boolean(ownLogin?.emailChangedAt || ownLogin?.passwordHash);
        await getPrismaClient().user.update({
          where: { id: userId },
          data: {
            discordId: discordProfile.id,
            discordUsername: discordProfile.username,
            discordGlobalName: discordProfile.global_name ?? null,
            discordAvatarUrl: discordProfile.avatar
              ? `https://cdn.discordapp.com/avatars/${discordProfile.id}/${discordProfile.avatar}.png`
              : null,
            discordVerifiedAt: new Date(),
            ...(discordProfile.email && !keepEmail
              ? { email: discordProfile.email.toLowerCase() }
              : {}),
          },
        });
      } catch (error: unknown) {
        logger.warn("Discord OAuth profile synchronization failed", {
          userId,
          ...safeAuthErrorDetails(error),
          failedPhase: "discord_profile_persistence",
        });
      }
      return true;
    },
    session({ session, user }) {
      session.user = {
        ...session.user,
        id: user.id,
        canonicalUserId: Number(user.id),
        name: user.displayName,
        image: user.image,
        displayName: user.displayName,
        roles: user.roles,
        active: user.active,
        themePreference: user.themePreference,
        unreadNotificationCount: user.unreadNotificationCount,
      };

      return session;
    },
  },
});
