import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";

/** Outbound email payload. */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<void>;
}

/**
 * Zoho Mail / SMTP transactional email delivery provider for Xhare (`xhare.cc`).
 * Sends real emails when `SMTP_USER` and `SMTP_PASS` are configured; safely logs
 * in local development when `SMTP_PASS` is unset.
 */
@Injectable()
export class SmtpEmailProvider implements EmailProvider {
  private readonly logger = new Logger(SmtpEmailProvider.name);
  private readonly transporter: Transporter | null = null;
  private readonly fromAddress: string;

  constructor(private readonly config: ConfigService) {
    const host = this.config.get<string>("SMTP_HOST", "smtp.zoho.com");
    const port = Number(this.config.get<string>("SMTP_PORT", "465"));
    const secure = this.config.get<string>("SMTP_SECURE", "true") !== "false";
    const user = this.config.get<string>("SMTP_USER", "");
    const pass = this.config.get<string>("SMTP_PASS", "");
    this.fromAddress = this.config.get<string>("SMTP_FROM", "Xhare <noreply@xhare.cc>");

    if (user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
      });
      this.logger.log(`SMTP email provider ready (${host}:${port} as ${user})`);
    } else {
      this.logger.log("SMTP_PASS unset — email provider running in local log mode.");
    }
  }

  async send(message: EmailMessage): Promise<void> {
    if (!this.transporter) {
      this.logger.log(`[email:dev] To=${message.to} | Subject="${message.subject}" | ${message.text}`);
      return;
    }

    await this.transporter.sendMail({
      from: this.fromAddress,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
  }
}

export class MockEmailProvider implements EmailProvider {
  async send(message: EmailMessage): Promise<void> {
    // eslint-disable-next-line no-console
    console.log(`[email:mock] ${message.subject} -> ${message.to}`);
  }
}
