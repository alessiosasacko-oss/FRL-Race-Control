import "server-only";
import nodemailer from "nodemailer";
import { logger } from "@/lib/observability/logger";

export function emailConfigured(): boolean {
  return Boolean(process.env.SMTP_URL?.trim() && process.env.EMAIL_FROM?.trim());
}

/** Sends right away (password and e-mail links can't wait for the outbox run). False when it did not go out. */
export async function sendEmailNow(input: { to: string; subject: string; html: string }): Promise<boolean> {
  if (!emailConfigured()) return false;
  try {
    const transport = nodemailer.createTransport(process.env.SMTP_URL as string, { disableFileAccess: true, disableUrlAccess: true });
    await transport.sendMail({ from: process.env.EMAIL_FROM, to: input.to, subject: input.subject, html: input.html });
    return true;
  } catch (error: unknown) {
    logger.warn("Account e-mail could not be sent", { reason: error instanceof Error ? error.name : "unknown" });
    return false;
  }
}
