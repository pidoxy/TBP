import nodemailer from "nodemailer";
import type { Config } from "../config";
import type { Logger } from "./logger";

export interface Mail { to: string; subject: string; text: string; html?: string }
export interface Mailer { send(m: Mail): Promise<void>; outbox?: Mail[] }

export function makeMailer(cfg: Config, log: Logger): Mailer {
  if (cfg.EMAIL_DRIVER === "memory") {
    const outbox: Mail[] = [];
    return { outbox, async send(m) { outbox.push(m); } };
  }
  if (cfg.EMAIL_DRIVER === "smtp") {
    if (!cfg.EMAIL_HOST) throw new Error("EMAIL_HOST required for smtp driver");
    const t = nodemailer.createTransport({
      host: cfg.EMAIL_HOST, port: cfg.EMAIL_PORT ?? 587,
      auth: cfg.EMAIL_USERNAME ? { user: cfg.EMAIL_USERNAME, pass: cfg.EMAIL_PASSWORD } : undefined,
    });
    return { async send(m) { await t.sendMail({ from: cfg.EMAIL_FROM, ...m }); } };
  }
  // console driver (development only): prints the message so links can be followed locally.
  if (cfg.isProd) throw new Error("EMAIL_DRIVER=console is not allowed in production");
  return { async send(m) { log.info({ mail: { to: "[redacted]", subject: m.subject } }, "email (dev console)"); console.log(`\n--- DEV EMAIL to ${m.to}: ${m.subject}\n${m.text}\n---\n`); } };
}
