import "server-only";
import nodemailer from "nodemailer";

/**
 * Direct email, for messages that must not sit in the notifications table
 * (e.g. password reset links — founders can read every notification row).
 * Without SMTP_URL (dev) the message is printed to the server console.
 */
export async function sendEmail(to: string, subject: string, text: string) {
  const url = process.env.SMTP_URL;
  if (!url) {
    console.log(`[email → ${to}] ${subject}\n${text}`);
    return;
  }
  const t = nodemailer.createTransport(url);
  await t.sendMail({ from: process.env.EMAIL_FROM ?? "Full House <no-reply@fullhouse.agency>", to, subject, text });
}
