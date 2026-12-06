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

interface NumberedRow {
  num: string;
  bg: string;
  fg: string;
  html: string;
}

/**
 * Unified transactional email service for XHARE (`xhare.cc`).
 * Uses the signature XHARE light-card brand design (centered X logo, soft rose-blush
 * hero card, pill badges, numbered highlights, sleek dark pill CTA, and clean footer).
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
    const actionLabel = opts.verifyUrl ? "Verify Email" : "Open XHARE";

    const subject = opts.verifyUrl
      ? `Welcome to XHARE, ${opts.displayName} — Verify your email`
      : `Welcome to XHARE, ${opts.displayName}!`;

    const text = [
      `Welcome to XHARE, ${opts.displayName} (@${opts.username})!`,
      opts.provider === "google"
        ? "Your XHARE creator account was created seamlessly with Google Sign-In."
        : "Your XHARE creator account is ready.",
      "",
      "01. Watch HD short & long videos with Sinhala/English audio & subtitles",
      "02. Publish articles, join communities, and stream LIVE",
      "03. Earn directly from gifts, tips, and your audience",
      "",
      opts.verifyUrl
        ? `Verify your email address: ${opts.verifyUrl}`
        : `Visit your profile: ${this.siteUrl}/@${opts.username}`,
      "",
      "Team XHARE · xhare.cc",
    ].join("\n");

    const rowsHtml = renderNumberedRows([
      {
        num: "01",
        bg: "#fce7f3",
        fg: "#be185d",
        html: `Stream <strong>HD short &amp; full-length videos</strong> with multi-language AI audio &amp; subtitles`,
      },
      {
        num: "02",
        bg: "#fef3c7",
        fg: "#b45309",
        html: `Join <strong>communities</strong>, read editorial articles, play mini-games &amp; go LIVE`,
      },
      {
        num: "03",
        bg: "#dcfce7",
        fg: "#15803d",
        html: `Earn transparently with <strong>direct gifts, tips &amp; creator payouts</strong>`,
      },
    ]);

    const extraCards = `
      ${
        opts.verifyUrl
          ? renderSecondaryCard({
              eyebrow: "01 / Quick Verify",
              eyebrowColor: "#c81e4b",
              title: "Confirm your email in one tap",
              subtitle: `Verifying unlocks full creator publishing, notifications, and account recovery for @${safeHandle}.`,
              panelBg: "#fff1f5",
              panelBorder: "#fbcfe8",
              panelHtml: `
                <p style="margin:0 0 10px;font-size:13px;color:#3f3f46;line-height:1.6;">
                  Button not working? Copy and paste this secure link into your browser:
                </p>
                <p style="margin:0;font-size:12px;word-break:break-all;line-height:1.5;">
                  <a href="${escapeHtml(opts.verifyUrl)}" style="color:#c81e4b;text-decoration:none;font-weight:600;">${escapeHtml(opts.verifyUrl)}</a>
                </p>
              `,
            })
          : ""
      }
      ${renderSecondaryCard({
        eyebrow: `${opts.verifyUrl ? "02" : "01"} / සිංහලෙන් කෙටියෙන්`,
        eyebrowColor: "#15803d",
        title: "XHARE වෙත සාදරයෙන් පිළිගනිමු!",
        subtitle: "",
        panelBg: "#ecfdf5",
        panelBorder: "#bbf7d0",
        panelHtml: `
          <p style="margin:0;font-size:13px;color:#1f2937;line-height:1.75;">
            <strong>@${safeHandle}</strong> ගිණුම දැන් සූදානම්! සිංහල හා ඉංග්‍රීසි audio/subtitles එක්ක HD වීඩියෝ නරඹන්න,
            ඔබේම වීඩියෝ හා ලිපි share කරන්න, communities වලට එකතු වෙන්න.
          </p>
        `,
      })}
    `;

    const html = this.wrapBrandLayout({
      preheader: opts.verifyUrl
        ? `Verify your email to activate @${opts.username} on XHARE.`
        : `Welcome to XHARE, ${opts.displayName} (@${opts.username})!`,
      badge: opts.verifyUrl ? "VERIFY YOUR EMAIL" : "WELCOME TO XHARE",
      eyebrow: `Account ready for <strong>${safeName}</strong> (@${safeHandle})`,
      headlineHtml: `Welcome to <span style="color:#d92652;">XHARE.</span>`,
      heroBodyHtml: rowsHtml,
      ctaLabel: `${actionLabel} &rarr;`,
      ctaUrl: actionUrl,
      secondaryLinkLabel: "Explore Feed",
      secondaryLinkUrl: this.siteUrl,
      extraCardsHtml: extraCards,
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

  async sendPasswordResetEmail(opts: {
    to: string;
    displayName?: string | null;
    username?: string | null;
    resetUrl: string;
  }) {
    const label = opts.displayName || opts.username || opts.to;
    const safeLabel = escapeHtml(label);
    const safeUrl = escapeHtml(opts.resetUrl);
    const subject = "Reset your XHARE password";
    const text = [
      `Hi ${label},`,
      "",
      "We received a request to reset your XHARE password. This link expires in 1 hour:",
      opts.resetUrl,
      "",
      "If you did not ask for this, you can safely ignore this email — your password will stay unchanged.",
      "",
      "Team XHARE · xhare.cc",
    ].join("\n");

    const rowsHtml = renderNumberedRows([
      {
        num: "01",
        bg: "#fce7f3",
        fg: "#be185d",
        html: `Tap <strong>Reset Password</strong> below within the next <strong>60 minutes</strong>`,
      },
      {
        num: "02",
        bg: "#fef3c7",
        fg: "#b45309",
        html: `Choose a strong new password — existing sessions will be signed out for safety`,
      },
      {
        num: "03",
        bg: "#dcfce7",
        fg: "#15803d",
        html: `Didn't request this? Simply ignore this email and your account stays protected`,
      },
    ]);

    const extraCards = renderSecondaryCard({
      eyebrow: "Direct Link",
      eyebrowColor: "#c81e4b",
      title: "Trouble tapping the button?",
      subtitle: "Copy and paste this one-time reset link directly into your browser.",
      panelBg: "#f8fafc",
      panelBorder: "#e2e8f0",
      panelHtml: `<p style="margin:0;font-size:12px;word-break:break-all;line-height:1.5;"><a href="${safeUrl}" style="color:#c81e4b;text-decoration:none;font-weight:600;">${safeUrl}</a></p>`,
    });

    const html = this.wrapBrandLayout({
      preheader: "Use this one-time link to reset your XHARE password (expires in 1 hour).",
      badge: "PASSWORD RESET",
      eyebrow: `Security request for <strong>${safeLabel}</strong>`,
      headlineHtml: `Reset your <span style="color:#d92652;">password.</span>`,
      heroBodyHtml: rowsHtml,
      ctaLabel: "Reset Password &rarr;",
      ctaUrl: opts.resetUrl,
      secondaryLinkLabel: "Security Settings",
      secondaryLinkUrl: `${this.siteUrl}/settings/security`,
      extraCardsHtml: extraCards,
    });

    return this.send({
      to: opts.to,
      subject,
      text,
      html,
      template: "ALERT",
      metadata: { event: "PASSWORD_RESET" },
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
      ? `XHARE Gift Receipt #${opts.invoiceNumber} — @${opts.creatorUsername}`
      : `XHARE Invoice #${opts.invoiceNumber} — ${opts.itemName}`;
    const paidDate = new Date().toISOString().slice(0, 10);

    const text = [
      `XHARE Official Invoice #${opts.invoiceNumber}`,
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
      "",
      "Team XHARE · xhare.cc",
    ]
      .filter(Boolean)
      .join("\n");

    const splitRows = isGift
      ? `
        <tr>
          <td style="padding:10px 0;border-bottom:1px dashed #e5e7eb;color:#52525b;font-size:13px;">Creator Share (60% to @${escapeHtml(opts.creatorUsername ?? "")})</td>
          <td style="padding:10px 0;border-bottom:1px dashed #e5e7eb;color:#15803d;font-size:13px;font-weight:700;text-align:right;">+${(opts.creatorCoins ?? 0).toLocaleString()} coins</td>
        </tr>
        <tr>
          <td style="padding:10px 0;border-bottom:1px dashed #e5e7eb;color:#52525b;font-size:13px;">Platform Fee (40%)</td>
          <td style="padding:10px 0;border-bottom:1px dashed #e5e7eb;color:#27272a;font-size:13px;text-align:right;">${(opts.platformCoins ?? 0).toLocaleString()} coins</td>
        </tr>
      `
      : "";

    const receiptCard = renderSecondaryCard({
      eyebrow: `Invoice #${escapeHtml(opts.invoiceNumber)} · ${escapeHtml(paidDate)}`,
      eyebrowColor: "#c81e4b",
      title: "Transaction Summary",
      subtitle: "Keep this email for your records. Full history is available anytime in your Wallet.",
      panelBg: "#fafafa",
      panelBorder: "#e4e4e7",
      panelHtml: `
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
          <tr>
            <td style="padding:9px 0;border-bottom:1px dashed #e5e7eb;color:#52525b;font-size:13px;">Order ID</td>
            <td style="padding:9px 0;border-bottom:1px dashed #e5e7eb;color:#18181b;font-size:12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;text-align:right;">${escapeHtml(opts.orderId)}</td>
          </tr>
          <tr>
            <td style="padding:9px 0;border-bottom:1px dashed #e5e7eb;color:#52525b;font-size:13px;">Item</td>
            <td style="padding:9px 0;border-bottom:1px dashed #e5e7eb;color:#18181b;font-size:13px;font-weight:700;text-align:right;">${escapeHtml(opts.itemName)}</td>
          </tr>
          <tr>
            <td style="padding:9px 0;border-bottom:1px dashed #e5e7eb;color:#52525b;font-size:13px;">Coins</td>
            <td style="padding:9px 0;border-bottom:1px dashed #e5e7eb;color:#b45309;font-size:13px;font-weight:700;text-align:right;">${opts.coins.toLocaleString()} coins</td>
          </tr>
          ${splitRows}
          <tr>
            <td style="padding:9px 0;border-bottom:1px dashed #e5e7eb;color:#52525b;font-size:13px;">Payment Method</td>
            <td style="padding:9px 0;border-bottom:1px dashed #e5e7eb;color:#18181b;font-size:13px;text-align:right;">${escapeHtml(opts.paymentMethod)}</td>
          </tr>
          <tr>
            <td style="padding:12px 0 2px;color:#0f172a;font-size:14px;font-weight:800;">Total Paid</td>
            <td style="padding:12px 0 2px;color:#d92652;font-size:18px;font-weight:800;text-align:right;">${escapeHtml(opts.amountDisplay)}</td>
          </tr>
        </table>
      `,
    });

    const html = this.wrapBrandLayout({
      preheader: `Official receipt #${opts.invoiceNumber} — ${opts.amountDisplay} (${opts.itemName}).`,
      badge: isGift ? "GIFT RECEIPT" : "PAYMENT RECEIPT",
      eyebrow: `Thank you, <strong>${escapeHtml(opts.customerName)}</strong>`,
      headlineHtml: isGift
        ? `Creator gift <span style="color:#d92652;">confirmed.</span>`
        : `Payment <span style="color:#d92652;">confirmed.</span>`,
      heroBodyHtml: `
        <p style="margin:0 0 4px;font-size:14px;color:#3f3f46;line-height:1.65;">
          Your purchase of <strong>${escapeHtml(opts.itemName)}</strong> (${opts.coins.toLocaleString()} coins · <strong>${escapeHtml(opts.amountDisplay)}</strong>) was processed successfully.
        </p>
      `,
      ctaLabel: "Open Wallet &rarr;",
      ctaUrl: `${this.siteUrl}/wallet`,
      secondaryLinkLabel: "Explore XHARE",
      secondaryLinkUrl: this.siteUrl,
      extraCardsHtml: receiptCard,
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
      "Team XHARE · xhare.cc",
    ].join("\n");

    const detailsCard = renderSecondaryCard({
      eyebrow: "Session Details",
      eyebrowColor: "#b45309",
      title: "Sign-in overview",
      subtitle: "If this was you, no action is needed. Otherwise revoke this session right away.",
      panelBg: "#fffbeb",
      panelBorder: "#fde68a",
      panelHtml: `
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px;">
          <tr>
            <td style="padding:8px 0;color:#52525b;">Device</td>
            <td style="padding:8px 0;color:#18181b;font-weight:700;text-align:right;">${safeDevice}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;border-top:1px dashed #fcd34d;color:#52525b;">Sign-in method</td>
            <td style="padding:8px 0;border-top:1px dashed #fcd34d;color:#18181b;font-weight:600;text-align:right;">${escapeHtml(opts.provider || "Email & Password")}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;border-top:1px dashed #fcd34d;color:#52525b;">IP address</td>
            <td style="padding:8px 0;border-top:1px dashed #fcd34d;color:#18181b;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;text-align:right;">${safeIp}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;border-top:1px dashed #fcd34d;color:#52525b;">Time (UTC)</td>
            <td style="padding:8px 0;border-top:1px dashed #fcd34d;color:#18181b;text-align:right;">${escapeHtml(timeStr)}</td>
          </tr>
        </table>
      `,
    });

    const html = this.wrapBrandLayout({
      preheader: `New sign-in detected on ${opts.deviceLabel || "a new device"} for @${opts.username}.`,
      badge: "SECURITY NOTICE",
      eyebrow: `Account alert for <strong>${safeName}</strong> (@${escapeHtml(opts.username)})`,
      headlineHtml: `New device <span style="color:#d92652;">sign-in.</span>`,
      heroBodyHtml: `
        <p style="margin:0;font-size:14px;color:#3f3f46;line-height:1.65;">
          Your XHARE account was just accessed from a device we haven't seen before (<strong>${safeDevice}</strong>).
        </p>
      `,
      ctaLabel: "Review Sessions &rarr;",
      ctaUrl: `${this.siteUrl}/settings/security`,
      secondaryLinkLabel: "Notification Settings",
      secondaryLinkUrl: `${this.siteUrl}/settings/notifications`,
      extraCardsHtml: detailsCard,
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

  private wrapBrandLayout(opts: {
    preheader: string;
    badge: string;
    eyebrow: string;
    headlineHtml: string;
    heroBodyHtml: string;
    ctaLabel: string;
    ctaUrl: string;
    secondaryLinkLabel?: string;
    secondaryLinkUrl?: string;
    extraCardsHtml?: string;
  }): string {
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light" />
  </head>
  <body style="margin:0;padding:0;background-color:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;-webkit-font-smoothing:antialiased;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(opts.preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f5f7;padding:30px 14px 36px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;">
            <!-- Centered Brand Logo -->
            <tr>
              <td align="center" style="padding:0 0 22px;">
                <a href="${escapeHtml(this.siteUrl)}" style="text-decoration:none;display:inline-block;">
                  <div style="display:inline-block;background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;padding:8px;box-shadow:0 2px 8px rgba(15,23,42,0.05);">
                    <img src="${escapeHtml(this.logoUrl)}" width="36" height="36" alt="XHARE" style="display:block;width:36px;height:36px;border:0;" />
                  </div>
                  <div style="margin-top:7px;font-size:11px;font-weight:800;letter-spacing:0.26em;color:#18181b;text-transform:uppercase;">XHARE</div>
                </a>
              </td>
            </tr>

            <!-- Hero Soft-Rose Gradient Card -->
            <tr>
              <td style="background-color:#fff5f7;background-image:linear-gradient(155deg,#fff0f4 0%,#fff8fa 46%,#ffffff 100%);border:1px solid #f2e4e9;border-radius:24px;padding:30px 28px;box-shadow:0 8px 24px rgba(15,23,42,0.04);">
                <div style="margin:0 0 18px;">
                  <span style="display:inline-block;background-color:#ffe4ec;color:#c81e4b;font-size:10px;font-weight:800;letter-spacing:0.09em;text-transform:uppercase;padding:5px 12px;border-radius:999px;">
                    ${escapeHtml(opts.badge)}
                  </span>
                </div>
                <p style="margin:0 0 8px;font-size:13.5px;color:#52525b;line-height:1.5;">
                  ${opts.eyebrow}
                </p>
                <h1 style="margin:0 0 20px;font-size:27px;line-height:1.2;font-weight:800;letter-spacing:-0.025em;color:#0f172a;">
                  ${opts.headlineHtml}
                </h1>
                ${opts.heroBodyHtml}
                <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px;">
                  <tr>
                    <td style="vertical-align:middle;">
                      <a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;background-color:#111111;color:#ffffff;text-decoration:none;font-size:13.5px;font-weight:700;padding:12px 24px;border-radius:999px;line-height:1.2;">
                        ${opts.ctaLabel}
                      </a>
                    </td>
                    ${
                      opts.secondaryLinkLabel && opts.secondaryLinkUrl
                        ? `<td style="vertical-align:middle;padding-left:16px;">
                            <a href="${escapeHtml(opts.secondaryLinkUrl)}" style="color:#c81e4b;text-decoration:none;font-size:13px;font-weight:700;">
                              ${escapeHtml(opts.secondaryLinkLabel)}
                            </a>
                          </td>`
                        : ""
                    }
                  </tr>
                </table>
              </td>
            </tr>

            ${opts.extraCardsHtml || ""}

            <!-- Clean Minimal Footer -->
            <tr>
              <td align="center" style="padding:24px 12px 4px;font-size:12px;color:#71717a;line-height:1.7;">
                <p style="margin:0 0 4px;">
                  <strong style="color:#27272a;">Team XHARE</strong> &middot;
                  <a href="${escapeHtml(this.siteUrl)}" style="color:#52525b;text-decoration:none;font-weight:600;">xhare.cc</a>
                </p>
                <p style="margin:0;">
                  <a href="${escapeHtml(this.siteUrl)}/settings/notifications" style="color:#71717a;text-decoration:none;">Notification preferences</a>
                  &middot;
                  <a href="mailto:support@xhare.cc" style="color:#71717a;text-decoration:none;">support@xhare.cc</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  }
}

function renderNumberedRows(rows: NumberedRow[]): string {
  const trs = rows
    .map((r, i) => {
      const border = i < rows.length - 1 ? "border-bottom:1px dashed #e5e7eb;" : "";
      return `
        <tr>
          <td width="34" style="padding:11px 0;${border}vertical-align:middle;">
            <span style="display:inline-block;width:24px;height:24px;line-height:24px;text-align:center;border-radius:999px;background-color:${r.bg};color:${r.fg};font-size:10.5px;font-weight:800;">
              ${escapeHtml(r.num)}
            </span>
          </td>
          <td style="padding:11px 0 11px 8px;${border}font-size:13.5px;color:#27272a;line-height:1.5;vertical-align:middle;">
            ${r.html}
          </td>
        </tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${trs}</table>`;
}

function renderSecondaryCard(opts: {
  eyebrow: string;
  eyebrowColor: string;
  title: string;
  subtitle: string;
  panelBg: string;
  panelBorder: string;
  panelHtml: string;
}): string {
  return `
    <tr><td style="height:14px;line-height:14px;font-size:1px;">&nbsp;</td></tr>
    <tr>
      <td style="background-color:#ffffff;border:1px solid #e9eaee;border-radius:24px;padding:26px 26px;box-shadow:0 4px 16px rgba(15,23,42,0.03);">
        <p style="margin:0 0 6px;font-size:11px;font-weight:800;color:${opts.eyebrowColor};letter-spacing:0.04em;text-align:center;">
          ${opts.eyebrow}
        </p>
        <h2 style="margin:0 0 ${opts.subtitle ? "8px" : "16px"};font-size:19px;font-weight:800;color:#0f172a;text-align:center;line-height:1.3;">
          ${escapeHtml(opts.title)}
        </h2>
        ${
          opts.subtitle
            ? `<p style="margin:0 0 16px;font-size:13px;color:#64748b;text-align:center;line-height:1.55;">${escapeHtml(opts.subtitle)}</p>`
            : ""
        }
        <div style="background-color:${opts.panelBg};border:1px solid ${opts.panelBorder};border-radius:16px;padding:16px 18px;">
          ${opts.panelHtml}
        </div>
      </td>
    </tr>`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
