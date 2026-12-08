"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getPrismaClient } from "@/lib/db/prisma";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { emailConfigured, sendEmailNow } from "@/lib/email/send-now";
import { renderAccountEmail } from "@/lib/email/templates";
import { logger } from "@/lib/observability/logger";
import { hashPassword, normalizeEmail, passwordProblem, verifyPassword } from "./password";
import {
  hashLinkToken,
  isSecureRequest,
  isWellFormedToken,
  newLinkToken,
  safeCallbackPath,
  sessionCookieName,
  TOKEN_PURPOSE,
} from "./one-time-token";
import { clearAttempts, takeAttempt } from "./rate-limit";

export type AccountFormState = { status: "idle" | "success" | "error"; message: string };

const SESSION_DAYS = 30;
const RESET_MINUTES = 60;
const EMAIL_CHANGE_HOURS = 24;
const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;
const TOO_MANY = "Zu viele Versuche. Warte bitte 15 Minuten und versuch es dann noch einmal.";
const NO_MAIL = "Der E-Mail-Versand ist gerade nicht eingerichtet. Melde dich bitte beim Race Control.";

const fail = (message: string): AccountFormState => ({ status: "error", message });
const done = (message: string): AccountFormState => ({ status: "success", message });
const field = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

async function requestInfo() {
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host");
  const proto = list.get("x-forwarded-proto");
  const secure = isSecureRequest(proto, host);
  const ip = (list.get("x-forwarded-for") ?? "").split(",")[0].trim() || list.get("x-real-ip") || "unknown";
  const baseUrl = process.env.AUTH_URL?.replace(/\/$/, "") || `${secure ? "https" : "http"}://${host ?? "localhost:3000"}`;
  return { secure, ip, baseUrl };
}

/** Same kind of session Discord sign-in creates (database row + Auth.js cookie). */
async function startSession(userId: number) {
  const { secure } = await requestInfo();
  const sessionToken = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await getPrismaClient().session.create({ data: { sessionToken, userId, expires } });
  (await cookies()).set(sessionCookieName(secure), sessionToken, { httpOnly: true, sameSite: "lax", secure, path: "/", expires });
}

async function currentSessionToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(sessionCookieName(true))?.value ?? store.get(sessionCookieName(false))?.value ?? null;
}

async function mail(to: string, displayName: string, subject: string, body: Omit<Parameters<typeof renderAccountEmail>[0], "displayName">) {
  return sendEmailNow({ to, subject, html: renderAccountEmail({ displayName, ...body }) });
}

// ---------------------------------------------------------------- sign-in

export async function loginWithPasswordAction(_previous: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const email = normalizeEmail(formData.get("email"));
  const password = field(formData, "password");
  if (!email || !password) return fail("Gib deine E-Mail-Adresse und dein Passwort ein.");

  const { ip } = await requestInfo();
  const [emailOk, ipOk] = await Promise.all([
    takeAttempt(`login:email:${email}`, 8, FIFTEEN_MINUTES),
    takeAttempt(`login:ip:${ip}`, 40, FIFTEEN_MINUTES),
  ]);
  if (!emailOk || !ipOk) return fail(TOO_MANY);

  const user = await getPrismaClient().user.findUnique({
    where: { email },
    select: { id: true, passwordHash: true, active: true, lockedAt: true, roles: true, discordVerifiedAt: true },
  });
  const correct = await verifyPassword(password, user?.passwordHash);
  if (!user || !correct) {
    return fail("E-Mail oder Passwort stimmt nicht. Noch kein Passwort? Melde dich mit Discord an und leg es in den Einstellungen fest.");
  }
  if (!user.active || user.lockedAt || user.roles.length === 0 || !user.discordVerifiedAt) {
    return fail("Mit diesem Konto ist keine Anmeldung möglich. Melde dich beim Race Control.");
  }

  await clearAttempts(`login:email:${email}`);
  await startSession(user.id);
  // Same as after a Discord sign-in: refresh roles and driver profile from Discord in the background.
  after(async () => {
    const { syncMemberOnLogin } = await import("@/lib/discord/member-sync");
    await syncMemberOnLogin(user.id).catch(() => undefined);
  });
  redirect(safeCallbackPath(formData.get("callbackUrl")));
}

// ---------------------------------------------------------------- forgotten password

export async function requestPasswordResetAction(_previous: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const email = normalizeEmail(formData.get("email"));
  if (!email) return fail("Das ist keine gültige E-Mail-Adresse.");
  if (!emailConfigured()) return fail(NO_MAIL);

  const { ip, baseUrl } = await requestInfo();
  const [emailOk, ipOk] = await Promise.all([
    takeAttempt(`reset:email:${email}`, 3, ONE_HOUR),
    takeAttempt(`reset:ip:${ip}`, 10, ONE_HOUR),
  ]);
  if (!emailOk || !ipOk) return fail("Es wurden schon mehrere Links angefordert. Schau in dein Postfach oder versuch es in einer Stunde wieder.");

  // Same answer whether the address exists or not – nobody can test which e-mails are members.
  const answer = done(`Wenn ${email} zu einem Konto gehört, kommt gleich eine Mail mit einem Link. Er gilt ${RESET_MINUTES} Minuten. Schau auch im Spam-Ordner nach.`);
  const prisma = getPrismaClient();
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, displayName: true, active: true, lockedAt: true, discordVerifiedAt: true } });
  if (!user || !user.active || user.lockedAt || !user.discordVerifiedAt) return answer;

  const { token, tokenHash } = newLinkToken();
  await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { userId: user.id, purpose: TOKEN_PURPOSE.passwordReset } }),
    prisma.authToken.create({
      data: { userId: user.id, purpose: TOKEN_PURPOSE.passwordReset, tokenHash, expiresAt: new Date(Date.now() + RESET_MINUTES * 60 * 1000) },
    }),
  ]);
  await mail(email, user.displayName, "Neues Passwort für FRL Race Control", {
    title: "Neues Passwort festlegen",
    message: `Über den Knopf legst du ein neues Passwort fest. Der Link gilt ${RESET_MINUTES} Minuten und nur einmal.`,
    buttonLabel: "Neues Passwort festlegen",
    href: `${baseUrl}/login/passwort-neu?token=${token}`,
    footnote: "Du hast das nicht angefordert? Dann ignorier diese Mail – dein Passwort bleibt, wie es ist.",
  });
  return answer;
}

export async function resetPasswordAction(_previous: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const token = formData.get("token");
  const password = field(formData, "password");
  if (!isWellFormedToken(token)) return fail("Der Link ist ungültig. Fordere bitte einen neuen an.");
  if (password !== field(formData, "confirm")) return fail("Die beiden Passwörter sind nicht gleich.");

  const prisma = getPrismaClient();
  const record = await prisma.authToken.findUnique({
    where: { tokenHash: hashLinkToken(token) },
    select: { id: true, purpose: true, usedAt: true, expiresAt: true, user: { select: { id: true, email: true, displayName: true, active: true, lockedAt: true } } },
  });
  if (!record || record.purpose !== TOKEN_PURPOSE.passwordReset || record.usedAt || record.expiresAt < new Date() || !record.user.active || record.user.lockedAt) {
    return fail("Der Link ist abgelaufen oder wurde schon benutzt. Fordere bitte einen neuen an.");
  }
  const problem = passwordProblem(password, record.user.email);
  if (problem) return fail(problem);

  const passwordHash = await hashPassword(password);
  const now = new Date();
  await prisma.$transaction([
    prisma.user.update({ where: { id: record.user.id }, data: { passwordHash, passwordUpdatedAt: now } }),
    prisma.authToken.update({ where: { id: record.id }, data: { usedAt: now } }),
    prisma.authToken.deleteMany({ where: { userId: record.user.id, purpose: TOKEN_PURPOSE.passwordReset, usedAt: null } }),
    // Whoever might know the old password is signed out everywhere.
    prisma.session.deleteMany({ where: { userId: record.user.id } }),
    prisma.mobileSession.updateMany({ where: { userId: record.user.id, revokedAt: null }, data: { revokedAt: now } }),
  ]);
  if (record.user.email) {
    await mail(record.user.email, record.user.displayName, "Dein Passwort wurde geändert", {
      title: "Passwort geändert",
      message: "Dein Passwort für FRL Race Control wurde gerade über den Link aus der Mail neu festgelegt. Du wurdest auf allen Geräten abgemeldet.",
      footnote: "Warst du das nicht? Melde dich sofort beim Race Control und setz dein Passwort neu.",
    });
  }
  redirect("/login?passwort=neu");
}

// ---------------------------------------------------------------- settings (signed in)

export async function changePasswordAction(_previous: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const actor = await requireAuthenticatedUser();
  const prisma = getPrismaClient();
  const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { email: true, passwordHash: true, displayName: true } });
  if (!user) return fail("Konto nicht gefunden.");
  if (!user.email) return fail("Hinterlege zuerst eine E-Mail-Adresse – mit ihr meldest du dich später an.");

  if (!(await takeAttempt(`password:user:${actor.id}`, 10, FIFTEEN_MINUTES))) return fail(TOO_MANY);
  if (user.passwordHash && !(await verifyPassword(field(formData, "current"), user.passwordHash))) {
    return fail("Dein aktuelles Passwort stimmt nicht.");
  }
  const password = field(formData, "password");
  if (password !== field(formData, "confirm")) return fail("Die beiden neuen Passwörter sind nicht gleich.");
  const problem = passwordProblem(password, user.email);
  if (problem) return fail(problem);

  const firstTime = !user.passwordHash;
  const keep = await currentSessionToken();
  await prisma.$transaction([
    prisma.user.update({ where: { id: actor.id }, data: { passwordHash: await hashPassword(password), passwordUpdatedAt: new Date() } }),
    // Other browsers are signed out; this one stays.
    prisma.session.deleteMany({ where: { userId: actor.id, ...(keep ? { sessionToken: { not: keep } } : {}) } }),
  ]);
  const sent = await mail(user.email, user.displayName, firstTime ? "Passwort für FRL Race Control festgelegt" : "Dein Passwort wurde geändert", {
    title: firstTime ? "Passwort festgelegt" : "Passwort geändert",
    message: firstTime
      ? `Du kannst dich ab jetzt auch mit ${user.email} und deinem Passwort anmelden – Discord geht weiterhin.`
      : "Dein Passwort für FRL Race Control wurde gerade in den Einstellungen geändert. Andere Geräte wurden abgemeldet.",
    footnote: "Warst du das nicht? Melde dich sofort beim Race Control und setz über „Passwort vergessen“ ein neues Passwort.",
  });
  revalidatePath("/settings");
  const note = sent ? ` Eine Bestätigung ist an ${user.email} unterwegs.` : "";
  return done((firstTime ? `Passwort festgelegt. Du kannst dich jetzt mit ${user.email} anmelden.` : "Passwort geändert. Andere Geräte wurden abgemeldet.") + note);
}

export async function requestEmailChangeAction(_previous: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const actor = await requireAuthenticatedUser();
  const email = normalizeEmail(formData.get("email"));
  if (!email) return fail("Das ist keine gültige E-Mail-Adresse.");
  if (!emailConfigured()) return fail(NO_MAIL);

  const prisma = getPrismaClient();
  const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { email: true, passwordHash: true, displayName: true } });
  if (!user) return fail("Konto nicht gefunden.");
  if (user.email === email) return fail("Das ist schon deine E-Mail-Adresse.");
  if (!(await takeAttempt(`email-change:user:${actor.id}`, 5, ONE_HOUR))) return fail("Du hast schon mehrere Änderungen angefordert. Versuch es in einer Stunde wieder.");
  if (user.passwordHash && !(await verifyPassword(field(formData, "current"), user.passwordHash))) {
    return fail("Dein Passwort stimmt nicht.");
  }
  const taken = await prisma.user.findFirst({ where: { email, id: { not: actor.id } }, select: { id: true } });
  if (taken) return fail("Diese E-Mail-Adresse gehört schon zu einem anderen Konto.");

  const { baseUrl } = await requestInfo();
  const { token, tokenHash } = newLinkToken();
  await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { userId: actor.id, purpose: TOKEN_PURPOSE.emailChange } }),
    prisma.authToken.create({
      data: { userId: actor.id, purpose: TOKEN_PURPOSE.emailChange, tokenHash, newEmail: email, expiresAt: new Date(Date.now() + EMAIL_CHANGE_HOURS * ONE_HOUR) },
    }),
  ]);
  const sent = await mail(email, user.displayName, "Bestätige deine neue E-Mail-Adresse", {
    title: "Neue E-Mail-Adresse bestätigen",
    message: `Tippe auf den Knopf, damit ${email} deine E-Mail-Adresse für FRL Race Control wird. Der Link gilt ${EMAIL_CHANGE_HOURS} Stunden.`,
    buttonLabel: "E-Mail-Adresse bestätigen",
    href: `${baseUrl}/login/email-bestaetigen?token=${token}`,
    footnote: "Du hast das nicht angefordert? Dann ignorier diese Mail – es ändert sich nichts.",
  });
  if (!sent) return fail("Die Mail konnte nicht verschickt werden. Prüf die Adresse oder versuch es später noch einmal.");
  return done(`Fast fertig: Wir haben einen Link an ${email} geschickt. Erst wenn du ihn öffnest, wird die neue Adresse übernommen.`);
}

export async function confirmEmailChangeAction(_previous: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const token = formData.get("token");
  if (!isWellFormedToken(token)) return fail("Der Link ist ungültig.");
  const prisma = getPrismaClient();
  const record = await prisma.authToken.findUnique({
    where: { tokenHash: hashLinkToken(token) },
    select: { id: true, purpose: true, usedAt: true, expiresAt: true, newEmail: true, user: { select: { id: true, email: true, displayName: true } } },
  });
  if (!record || record.purpose !== TOKEN_PURPOSE.emailChange || record.usedAt || record.expiresAt < new Date() || !record.newEmail) {
    return fail("Der Link ist abgelaufen oder wurde schon benutzt. Ändere die E-Mail-Adresse bitte noch einmal in den Einstellungen.");
  }
  const now = new Date();
  try {
    await prisma.$transaction([
      prisma.user.update({ where: { id: record.user.id }, data: { email: record.newEmail, emailVerified: now, emailChangedAt: now } }),
      prisma.authToken.update({ where: { id: record.id }, data: { usedAt: now } }),
    ]);
  } catch (error: unknown) {
    logger.warn("E-mail change could not be applied", { reason: error instanceof Error ? error.name : "unknown" });
    return fail("Diese E-Mail-Adresse gehört inzwischen zu einem anderen Konto.");
  }
  if (record.user.email && record.user.email !== record.newEmail) {
    await mail(record.user.email, record.user.displayName, "Deine E-Mail-Adresse wurde geändert", {
      title: "E-Mail-Adresse geändert",
      message: `Deine E-Mail-Adresse für FRL Race Control ist jetzt ${record.newEmail}. Mit dieser Adresse meldest du dich ab sofort an.`,
      footnote: "Warst du das nicht? Melde dich sofort beim Race Control.",
    });
  }
  revalidatePath("/settings");
  return done(`Erledigt: ${record.newEmail} ist jetzt deine E-Mail-Adresse. Damit meldest du dich ab sofort an.`);
}
