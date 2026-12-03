import { createHmac } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import { PrismaService } from "../prisma/prisma.service";

/** Derives an Amazon SES SMTP password from an IAM Secret Access Key using SigV4. */
function deriveAwsSesSmtpPassword(secretAccessKey: string, region: string): string {
  const hmac = (key: Buffer | string, msg: string) => createHmac("sha256", key).update(msg).digest();
  let sig = hmac(`AWS4${secretAccessKey}`, "11111111");
  sig = hmac(sig, region);
  sig = hmac(sig, "ses");
  sig = hmac(sig, "aws4_request");
  sig = hmac(sig, "SendRawEmail");
  return Buffer.concat([Buffer.from([0x04]), sig]).toString("base64");
}

export type MailTemplate = "WELCOME" | "VERIFY_EMAIL" | "INVOICE" | "GIFT_RECEIPT" | "ALERT" | "TEST";

export interface SendMailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
  template: MailTemplate;
  metadata?: Record<string, unknown>;
}

/**
 * Unified transactional email service for Xhare (`xhare.cc`).
 * Sends live email via AWS SES / SMTP when `SMTP_USER` and `SMTP_PASS` are
 * configured, falls back safely in local development, and logs every email in
 * PostgreSQL `email_logs` for admin inspection.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null = null;
  private readonly fromAddress: string;
  private readonly siteUrl: string;
  private readonly logoUrl = "https://xhare.cc/images/logo.png";

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const host = this.config.get<string>("SMTP_HOST", "email-smtp.ap-southeast-2.api.aws")
      .replace(/^(email-smtp\.[a-z0-9-]+)\.amazonaws\.com$/, "$1.api.aws");
    const port = Number(this.config.get<string>("SMTP_PORT", "465"));
    const secure = this.config.get<string>("SMTP_SECURE", "true") !== "false";
    const region = this.config.get<string>("AWS_SES_REGION", "ap-southeast-2");
    const user =
      this.config.get<string>("SMTP_USER", "") ||
      this.config.get<string>("AWS_SES_ACCESS_KEY_ID", "");
    const rawPass = this.config.get<string>("SMTP_PASS", "");
    const iamSecret = this.config.get<string>("AWS_SES_SECRET_ACCESS_KEY", "");
    const pass = rawPass || (iamSecret ? deriveAwsSesSmtpPassword(iamSecret, region) : "");
    this.fromAddress = this.config.get<string>("SMTP_FROM", "Xhare <noreply@xhare.cc>");
    this.siteUrl = this.config.get<string>("NEXT_PUBLIC_SITE_URL", "https://xhare.cc").replace(/\/+$/, "");

    if (user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
        connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
      });
      this.logger.log(`Transactional MailService configured (${host}:${port})`);
    } else {
      this.logger.log("SMTP credentials unset — MailService recording preview logs in PostgreSQL.");
    }
  }

  get isConfigured(): boolean {
    return Boolean(this.transporter);
  }

  async send(input: SendMailInput): Promise<{ ok: boolean; status: string }> {
    let status: "SENT" | "LOGGED_DEV" | "FAILED" = this.transporter ? "SENT" : "LOGGED_DEV";
    let errorMsg: string | null = null;

    if (this.transporter) {
      try {
        await this.transporter.sendMail({
          from: this.fromAddress,
          to: input.to,
          subject: input.subject,
          text: input.text,
          html: input.html,
        });
      } catch (err) {
        status = "FAILED";
        errorMsg = err instanceof Error ? err.message : String(err);
        this.logger.error(`Failed sending ${input.template} email to ${input.to}: ${errorMsg}`);
      }
    } else {
      this.logger.log(`[email:${input.template}] To=${input.to} | "${input.subject}" | ${input.text}`);
    }

    await this.prisma.client.emailLog
      .create({
        data: {
          toEmail: input.to,
          subject: input.subject,
          template: input.template,
          status,
          provider: this.transporter ? "aws-ses-smtp" : "local-log",
          previewText: input.text.slice(0, 500),
          htmlBody: input.html,
          error: errorMsg,
          metadata: (input.metadata ?? {}) as object,
        },
      })
      .catch((dbErr) => {
        this.logger.warn(`Failed persisting emailLog: ${dbErr}`);
      });

    return { ok: status !== "FAILED", status };
  }

  async sendWelcomeEmail(opts: {
    to: string;
    displayName: string;
    username: string;
    verifyUrl?: string;
    provider?: string;
  }) {
    const safeName = escapeHtml(opts.displayName || opts.username);
    const safeHandle = escapeHtml(opts.username);
    const actionUrl = opts.verifyUrl || `${this.siteUrl}/@${safeHandle}`;
    const actionLabel = opts.verifyUrl ? "Verify Email & Get Started" : "Explore Xhare Feed";

    const subject = opts.verifyUrl
      ? `Welcome to Xhare, ${opts.displayName} — Verify your email`
      : `Welcome to Xhare, ${opts.displayName}!`;

    const text = [
      `Welcome to Xhare, ${opts.displayName} (@${opts.username})!`,
      opts.provider === "google"
        ? "Your Xhare creator account was created seamlessly with Google Sign-In."
        : "Your Xhare creator account has been created.",
      "",
      "What is Xhare?",
      "Xhare is the next-generation video, editorial publication, and community ecosystem built for modern creators:",
      "• High-Definition Video: Stream and publish short and long HD videos with studio analytics.",
      "• Editorial Articles & Vault: Write rich articles with download vaults and SmartLink monetization.",
      "• Dedicated Communities: Lead topic groups, collaborate with peers, and organize discussions.",
      "• Audio & Music Vault: Tap into trending creator sounds and official royalty-free music.",
      "• Direct Monetization: Keep the majority of your virtual gifts, tips, and audience revenue.",
      "",
      opts.verifyUrl
        ? `Please verify your email address: ${opts.verifyUrl}`
        : `Visit your profile: ${this.siteUrl}/@${opts.username}`,
      "",
      "— The Xhare Team (xhare.cc)",
    ].join("\n");

    const html = this.wrapLayout({
      title: `Welcome to Xhare, ${safeName}!`,
      subtitle: `@${safeHandle} is now live on xhare.cc`,
      bodyHtml: `
        <p style="margin:0 0 16px;color:#334155;font-size:15px;line-height:1.7;">
          Hi <strong>${safeName}</strong>, thank you for joining <strong>Xhare</strong> — the high-performance video, editorial, and community ecosystem built for modern creators.
        </p>

        <p style="margin:0 0 22px;color:#64748b;font-size:14px;line-height:1.6;">
          Xhare was designed from the ground up to give creators full ownership over their audience, content, and revenue without algorithmic traps. Here is what you can do right now:
        </p>

        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:18px 20px;margin-bottom:24px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;vertical-align:top;">
                <strong style="color:#0f172a;font-size:14px;">🎬 High-Definition Video</strong>
                <p style="margin:4px 0 0;color:#64748b;font-size:13px;line-height:1.5;">Publish short clips and full-length HD features with creator studio analytics and zero arbitrary duration limits.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;vertical-align:top;">
                <strong style="color:#0f172a;font-size:14px;">✍️ Editorial Articles &amp; Resource Vault</strong>
                <p style="margin:4px 0 0;color:#64748b;font-size:13px;line-height:1.5;">Write rich formatted posts, attach downloadable project files, and earn through smart citations.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;vertical-align:top;">
                <strong style="color:#0f172a;font-size:14px;">👥 Dedicated Topic Communities</strong>
                <p style="margin:4px 0 0;color:#64748b;font-size:13px;line-height:1.5;">Join discussions, collaborate with verified creators, and build a real, engaged following.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:10px 0;vertical-align:top;">
                <strong style="color:#0f172a;font-size:14px;">💎 Transparent Direct Monetization</strong>
                <p style="margin:4px 0 0;color:#64748b;font-size:13px;line-height:1.5;">Receive virtual gifts, coin tips, and recurring support directly into your Xhare Wallet with fast payouts.</p>
              </td>
            </tr>
          </table>
        </div>

        <div style="margin:26px 0;text-align:center;">
          <a href="${escapeHtml(actionUrl)}" style="display:inline-block;background:#fe2c55;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 34px;border-radius:12px;font-size:15px;box-shadow:0 6px 20px rgba(254,44,85,0.35);">
            ${actionLabel} &rarr;
          </a>
        </div>

        ${
          opts.verifyUrl
            ? `<p style="margin:20px 0 0;color:#94a3b8;font-size:12px;line-height:1.5;text-align:center;">
                Button not working? Copy and paste this link into your browser:<br/>
                <a href="${escapeHtml(opts.verifyUrl)}" style="color:#fe2c55;word-break:break-all;">${escapeHtml(opts.verifyUrl)}</a>
              </p>`
            : ""
        }
      `,
    });

    return this.send({
      to: opts.to,
      subject,
      text,
      html,
      template: opts.verifyUrl ? "VERIFY_EMAIL" : "WELCOME",
      metadata: { username: opts.username, provider: opts.provider ?? "email" },
    });
  }

  async sendPurchaseInvoiceEmail(opts: {
    to: string;
    customerName: string;
    invoiceNumber: string;
    orderId: string;
    itemName: string;
    paymentMethod: string;
    amountDisplay: string;
    coins: number;
    creatorUsername?: string;
    creatorCoins?: number;
    platformCoins?: number;
    videoId?: string;
    isAutoRenew?: boolean;
  }) {
    const isGift = Boolean(opts.creatorUsername);
    const subject = isGift
      ? `Xhare Gift Receipt & Invoice #${opts.invoiceNumber} — @${opts.creatorUsername}`
      : `Xhare Invoice #${opts.invoiceNumber} — ${opts.itemName}`;

    const text = [
      `Xhare Official Invoice #${opts.invoiceNumber}`,
      `Order ID: ${opts.orderId}`,
      `Customer: ${opts.customerName} (${opts.to})`,
      `Item: ${opts.itemName}`,
      `Coins: ${opts.coins.toLocaleString()}`,
      `Amount: ${opts.amountDisplay}`,
      `Payment Method: ${opts.paymentMethod}`,
      isGift
        ? `Creator Payout (60%): +${opts.creatorCoins ?? 0} coins to @${opts.creatorUsername} | Platform Fee (40%): ${opts.platformCoins ?? 0} coins`
        : "",
      opts.isAutoRenew ? "Billing Cycle: Monthly Auto-Renewal Enabled" : "",
      `View your Wallet & Ledger: ${this.siteUrl}/wallet`,
    ]
      .filter(Boolean)
      .join("\n");

    const splitRow = isGift
      ? `
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid #27272a;color:#a1a1aa;font-size:13px;">Creator Share (60% to @${escapeHtml(opts.creatorUsername ?? "")})</td>
          <td style="padding:10px 0;border-bottom:1px solid #27272a;color:#34d399;font-size:13px;font-weight:700;text-align:right;">+${(opts.creatorCoins ?? 0).toLocaleString()} coins</td>
        </tr>
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid #27272a;color:#a1a1aa;font-size:13px;">Platform Fee (40%)</td>
          <td style="padding:10px 0;border-bottom:1px solid #27272a;color:#d4d4d8;font-size:13px;text-align:right;">${(opts.platformCoins ?? 0).toLocaleString()} coins</td>
        </tr>
      `
      : "";

    const html = this.wrapLayout({
      title: isGift ? "Gift Invoice & Creator Receipt" : "Payment Invoice & Receipt",
      subtitle: `Invoice #${escapeHtml(opts.invoiceNumber)} · Paid ${escapeHtml(new Date().toISOString().slice(0, 10))}`,
      bodyHtml: `
        <p style="margin:0 0 16px;color:#d4d4d8;font-size:14px;">
          Thank you, <strong>${escapeHtml(opts.customerName)}</strong>. Here is your official Xhare transaction receipt.
        </p>
        <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:14px 0 20px;background:#111114;border:1px solid #27272a;border-radius:12px;padding:12px;">
          <tr>
            <td style="padding:10px 0;border-bottom:1px solid #27272a;color:#a1a1aa;font-size:13px;">Order ID</td>
            <td style="padding:10px 0;border-bottom:1px solid #27272a;color:#ffffff;font-size:13px;font-family:monospace;text-align:right;">${escapeHtml(opts.orderId)}</td>
          </tr>
          <tr>
            <td style="padding:10px 0;border-bottom:1px solid #27272a;color:#a1a1aa;font-size:13px;">Item</td>
            <td style="padding:10px 0;border-bottom:1px solid #27272a;color:#ffffff;font-size:13px;font-weight:600;text-align:right;">${escapeHtml(opts.itemName)}</td>
          </tr>
          <tr>
            <td style="padding:10px 0;border-bottom:1px solid #27272a;color:#a1a1aa;font-size:13px;">Coins Volume</td>
            <td style="padding:10px 0;border-bottom:1px solid #27272a;color:#fbbf24;font-size:13px;font-weight:700;text-align:right;">${opts.coins.toLocaleString()} coins</td>
          </tr>
          ${splitRow}
          <tr>
            <td style="padding:10px 0;border-bottom:1px solid #27272a;color:#a1a1aa;font-size:13px;">Method</td>
            <td style="padding:10px 0;border-bottom:1px solid #27272a;color:#d4d4d8;font-size:13px;text-align:right;">${escapeHtml(opts.paymentMethod)}</td>
          </tr>
          <tr>
            <td style="padding:12px 0 4px;color:#ffffff;font-size:15px;font-weight:700;">Total Charged</td>
            <td style="padding:12px 0 4px;color:#fe2c55;font-size:18px;font-weight:800;text-align:right;">${escapeHtml(opts.amountDisplay)}</td>
          </tr>
        </table>
        <a href="${escapeHtml(this.siteUrl)}/wallet" style="display:inline-block;background:#25f4ee;color:#09090b;text-decoration:none;font-weight:700;padding:10px 20px;border-radius:10px;font-size:13px;">
          Open Xhare Wallet
        </a>
      `,
    });

    return this.send({
      to: opts.to,
      subject,
      text,
      html,
      template: isGift ? "GIFT_RECEIPT" : "INVOICE",
      metadata: {
        invoiceNumber: opts.invoiceNumber,
        orderId: opts.orderId,
        coins: opts.coins,
        amountDisplay: opts.amountDisplay,
        creatorUsername: opts.creatorUsername ?? null,
        videoId: opts.videoId ?? null,
      },
    });
  }

  async sendNewDeviceSignInEmail(opts: {
    to: string;
    displayName: string;
    username: string;
    deviceLabel: string;
    ip?: string | null;
    provider?: string;
  }) {
    const safeName = escapeHtml(opts.displayName || opts.username);
    const safeDevice = escapeHtml(opts.deviceLabel || "New Device");
    const safeIp = escapeHtml((opts.ip || "Unknown").replace(/^::ffff:/, ""));
    const timeStr = new Date().toUTCString();
    const subject = `New sign-in to your XHARE account (@${opts.username})`;
    const text = [
      `Hi ${opts.displayName || opts.username},`,
      "",
      `We noticed a first-time sign-in to your XHARE account (@${opts.username}) from a new device:`,
      `• Device: ${opts.deviceLabel || "New Device"}`,
      `• Method: ${opts.provider || "Email & Password"}`,
      `• IP Address: ${(opts.ip || "Unknown").replace(/^::ffff:/, "")}`,
      `• Time (UTC): ${timeStr}`,
      "",
      "If this was you, you don't need to do anything.",
      `If you don't recognize this sign-in, review your active sessions and change your password immediately: ${this.siteUrl}/settings/security`,
      "",
      "— XHARE Security Team (xhare.cc)",
    ].join("\n");

    const html = this.wrapLayout({
      title: "New device sign-in detected",
      subtitle: `Security notice for @${escapeHtml(opts.username)}`,
      bodyHtml: `
        <p style="margin:0 0 16px;color:#334155;font-size:15px;line-height:1.65;">
          Hi <strong>${safeName}</strong>, your XHARE account was just signed in from a device we haven't seen before.
        </p>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:16px 18px;margin-bottom:20px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13.5px;">
            <tr>
              <td style="padding:7px 0;color:#64748b;">Device</td>
              <td style="padding:7px 0;color:#0f172a;font-weight:700;text-align:right;">${safeDevice}</td>
            </tr>
            <tr>
              <td style="padding:7px 0;border-top:1px solid #e2e8f0;color:#64748b;">Sign-in method</td>
              <td style="padding:7px 0;border-top:1px solid #e2e8f0;color:#0f172a;font-weight:600;text-align:right;">${escapeHtml(opts.provider || "Email & Password")}</td>
            </tr>
            <tr>
              <td style="padding:7px 0;border-top:1px solid #e2e8f0;color:#64748b;">IP address</td>
              <td style="padding:7px 0;border-top:1px solid #e2e8f0;color:#0f172a;font-family:monospace;text-align:right;">${safeIp}</td>
            </tr>
            <tr>
              <td style="padding:7px 0;border-top:1px solid #e2e8f0;color:#64748b;">Time (UTC)</td>
              <td style="padding:7px 0;border-top:1px solid #e2e8f0;color:#0f172a;text-align:right;">${escapeHtml(timeStr)}</td>
            </tr>
          </table>
        </div>
        <p style="margin:0 0 18px;color:#64748b;font-size:13.5px;line-height:1.6;">
          If this was you, no action is needed. If this wasn't you, secure your account right away:
        </p>
        <a href="${escapeHtml(this.siteUrl)}/settings/security" style="display:inline-block;background:#fe2c55;color:#ffffff;text-decoration:none;font-weight:700;padding:11px 22px;border-radius:10px;font-size:13.5px;">
          Review Security &amp; Sessions
        </a>
      `,
    });

    return this.send({
      to: opts.to,
      subject,
      text,
      html,
      template: "ALERT",
      metadata: {
        event: "NEW_DEVICE_SIGN_IN",
        deviceLabel: opts.deviceLabel,
        ip: (opts.ip || "").replace(/^::ffff:/, ""),
        provider: opts.provider || "password",
      },
    });
  }

  private wrapLayout(opts: { title: string; subtitle: string; bodyHtml: string }): string {
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800;900&display=swap');
    </style>
  </head>
  <body style="margin:0;padding:28px 16px;background:#f1f5f9;font-family:'Poppins',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;-webkit-font-smoothing:antialiased;">
    <div style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:20px;overflow:hidden;box-shadow:0 10px 30px -5px rgba(0,0,0,0.06);">
      <!-- Header -->
      <div style="padding:24px 28px;border-bottom:1px solid #f1f5f9;background:#ffffff;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:18px;">
          <tr>
            <td style="vertical-align:middle;">
              <span style="font-size:24px;font-weight:900;letter-spacing:-0.5px;color:#fe2c55;text-transform:uppercase;">
                XHARE<span style="color:#25f4ee;font-size:26px;">.</span>
              </span>
            </td>
            <td style="vertical-align:middle;text-align:right;">
              <span style="font-size:11px;font-weight:700;color:#64748b;letter-spacing:0.06em;text-transform:uppercase;background:#f8fafc;border:1px solid #e2e8f0;padding:4px 10px;border-radius:20px;">
                Official Platform
              </span>
            </td>
          </tr>
        </table>
        <h1 style="margin:0 0 6px;font-size:21px;font-weight:800;color:#0f172a;line-height:1.3;">${opts.title}</h1>
        <p style="margin:0;font-size:13px;color:#64748b;font-weight:500;">${opts.subtitle}</p>
      </div>

      <!-- Main Body -->
      <div style="padding:28px;">
        ${opts.bodyHtml}
      </div>

      <!-- Footer -->
      <div style="padding:18px 28px;border-top:1px solid #f1f5f9;background:#f8fafc;color:#94a3b8;font-size:12px;line-height:1.6;text-align:center;">
        <p style="margin:0 0 4px;">
          <strong style="color:#475569;">Xhare Creator Platform</strong> · <a href="${this.siteUrl}" style="color:#fe2c55;text-decoration:none;font-weight:600;">xhare.cc</a>
        </p>
        <p style="margin:0;">
          Direct creator video, publications, and communities. Questions? <a href="mailto:support@xhare.cc" style="color:#64748b;text-decoration:underline;">support@xhare.cc</a>
        </p>
      </div>
    </div>
  </body>
</html>`;
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
