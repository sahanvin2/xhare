import { createHmac, createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import * as nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import * as webpush from "web-push";
import { env } from "../env";
import { logger } from "../logger";
import {
  renderDigestEmailHtml,
  renderWelcomeEmailHtml,
  type DigestEmailExtras,
} from "../lib/email-template";

export interface PushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface WebPushPayload {
  title: string;
  body: string;
  data?: unknown;
}

export interface WebPushProvider {
  send(subscription: PushSubscriptionRecord, payload: WebPushPayload): Promise<void>;
}

/**
 * Real Web Push notification sender powered by `web-push` + VAPID keys.
 */
export class VapidWebPushProvider implements WebPushProvider {
  private configured = false;

  constructor() {
    if (env.vapidPublicKey && env.vapidPrivateKey) {
      try {
        webpush.setVapidDetails(env.vapidSubject, env.vapidPublicKey, env.vapidPrivateKey);
        this.configured = true;
      } catch (err) {
        logger.warn({ err }, "Failed to initialize VAPID details");
      }
    }
  }

  async send(subscription: PushSubscriptionRecord, payload: WebPushPayload): Promise<void> {
    if (!this.configured) {
      logger.debug("web-push: skipped (no VAPID keys)");
      return;
    }

    await webpush.sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.p256dh,
          auth: subscription.auth,
        },
      },
      JSON.stringify({
        title: payload.title,
        body: payload.body,
        icon: "/icon.png",
        badge: "/favicon-32x32.png",
        data: payload.data,
      }),
    );
  }
}

export interface EmailDigestProvider {
  sendDigest(to: string, subject: string, html: string): Promise<void>;
}

/**
 * Transactional email provider using Zoho Mail SMTP (or SES SMTP) via `nodemailer`.
 */
export class SmtpEmailDigestProvider implements EmailDigestProvider {
  private transporter: Transporter | null = null;
  private fromAddress: string;

  constructor() {
    const host = (process.env.SMTP_HOST || "email-smtp.ap-southeast-2.api.aws")
      .replace(/^(email-smtp\.[a-z0-9-]+)\.amazonaws\.com$/, "$1.api.aws");
    const port = Number(process.env.SMTP_PORT || "465");
    const secure = process.env.SMTP_SECURE !== "false";
    const region = process.env.AWS_SES_REGION || "ap-southeast-2";
    const user = process.env.SMTP_USER || process.env.AWS_SES_ACCESS_KEY_ID || "";
    const rawPass = process.env.SMTP_PASS || "";
    const iamSecret = process.env.AWS_SES_SECRET_ACCESS_KEY || "";
    const pass = rawPass || (iamSecret ? deriveAwsSesSmtpPassword(iamSecret, region) : "");
    this.fromAddress = process.env.SMTP_FROM || "Xhare <noreply@xhare.cc>";

    if (user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
        connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
      });
    }
  }

  get isConfigured(): boolean { return Boolean(this.transporter); }

  async verifyConnection(): Promise<boolean> {
    return this.transporter ? await this.transporter.verify() : false;
  }

  async sendDigest(
    to: string,
    subject: string,
    text: string,
    userId?: string,
    extras?: DigestEmailExtras,
  ): Promise<void> {
    if (!this.transporter) {
      throw new Error("SMTP is not configured for activity email.");
    }
    const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://xhare.cc").replace(/\/+$/, "");
    const secret = process.env.JWT_SECRET || process.env.JWT_ACCESS_SECRET || "";
    const signature = userId && secret ? createHmac("sha256", secret).update(`email-unsubscribe:${userId}`).digest("hex") : "";
    const unsubscribe = signature ? `${site}/api/v1/notifications/email/unsubscribe?uid=${encodeURIComponent(userId!)}&token=${signature}` : "";
    const highlightsText = (extras?.highlights ?? [])
      .slice(0, 3)
      .map((v, i) => `${i + 1}. ${v.title} (@${v.authorHandle}) — ${v.url}`)
      .join("\n");
    const ctaUrl = extras?.ctaUrl || site;
    const plain = [
      text,
      highlightsText ? `\nFresh on XHARE:\n${highlightsText}` : "",
      `\nOpen XHARE: ${ctaUrl}`,
      `Notification preferences: ${site}/settings/notifications`,
      unsubscribe ? `Unsubscribe: ${unsubscribe}` : "",
      "\nTeam XHARE · xhare.cc",
    ]
      .filter(Boolean)
      .join("\n");

    const html = renderDigestEmailHtml({
      site,
      to,
      subject,
      text,
      unsubscribeUrl: unsubscribe || undefined,
      extras,
    });

    await this.transporter.sendMail({
      from: this.fromAddress,
      to,
      subject: `[Xhare] ${subject}`,
      text: plain,
      ...(unsubscribe ? { headers: {
        "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      } } : {}),
      html,
    });
  }

  async sendWelcome(to: string, name: string, verifyUrl?: string): Promise<void> {
    if (!this.transporter) throw new Error("SMTP is not configured for welcome email.");
    const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://xhare.cc").replace(/\/+$/, "");
    const action = verifyUrl || site;
    const subject = `Welcome to XHARE, ${name}!`;
    const text = `Hi ${name},\n\nWelcome to XHARE! Discover HD videos with multi-language audio & subtitles, read articles, join communities, and share your own ideas.\n\n${verifyUrl ? "Verify your email to get started" : "Explore your feed"}: ${action}\n\nYou can manage activity emails and phone notifications in Settings → Notifications.\n\nTeam XHARE · xhare.cc`;
    const html = renderWelcomeEmailHtml({ site, to, name, verifyUrl });
    await this.transporter.sendMail({
      from: this.fromAddress, to, subject, text, html,
    });
  }
}

export const StubWebPushProvider = VapidWebPushProvider;
export const StubEmailDigestProvider = SmtpEmailDigestProvider;

function deriveAwsSesSmtpPassword(secretAccessKey: string, region: string): string {
  const hmac = (key: Buffer | string, msg: string) => createHmac("sha256", key).update(msg).digest();
  let sig = hmac(`AWS4${secretAccessKey}`, "11111111");
  sig = hmac(sig, region);
  sig = hmac(sig, "ses");
  sig = hmac(sig, "aws4_request");
  sig = hmac(sig, "SendRawEmail");
  return Buffer.concat([Buffer.from([0x04]), sig]).toString("base64");
}

export interface MobileDeviceRecord {
  id: string;
  token: string;
  platform: string;
}

/**
 * Firebase Cloud Messaging (FCM HTTP v1) dispatch provider for iOS/Android
 * mobile push notifications. Authenticates using a Google service account
 * (`FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY`) and gracefully
 * becomes a no-op when unconfigured in local development.
 */
export class FcmPushProvider {
  private readonly projectId: string;
  private readonly clientEmail: string;
  private readonly privateKey: string;
  private cachedToken: { token: string; expiresAt: number } | null = null;

  constructor() {
    let account: Record<string, string> = {};
    if (process.env.FCM_SERVICE_ACCOUNT_FILE) {
      account = JSON.parse(readFileSync(process.env.FCM_SERVICE_ACCOUNT_FILE, "utf8"));
    }
    this.projectId = (account.project_id || process.env.FCM_PROJECT_ID || "").trim();
    this.clientEmail = (account.client_email || process.env.FCM_CLIENT_EMAIL || "").trim();
    this.privateKey = (account.private_key || process.env.FCM_PRIVATE_KEY || "").replace(/\\n/g, "\n").trim();
  }

  get isConfigured(): boolean {
    return Boolean(this.projectId && this.clientEmail && this.privateKey);
  }

  private async getAccessToken(): Promise<string | null> {
    if (!this.isConfigured) return null;
    if (this.cachedToken && Date.now() < this.cachedToken.expiresAt - 60_000) {
      return this.cachedToken.token;
    }

    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
    const claim = Buffer.from(
      JSON.stringify({
        iss: this.clientEmail,
        scope: "https://www.googleapis.com/auth/firebase.messaging",
        aud: "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 3600,
      }),
    ).toString("base64url");

    const signer = createSign("RSA-SHA256");
    signer.update(`${header}.${claim}`);
    const signature = signer.sign(this.privateKey).toString("base64url");
    const assertion = `${header}.${claim}.${signature}`;

    const res = await fetch("https://oauth2.googleapis.com/token", {
      signal: AbortSignal.timeout(15000),
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
    });
    if (!res.ok) {
      logger.warn({ status: res.status }, "fcm: failed to exchange service account JWT");
      return null;
    }
    const json = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!json.access_token) return null;
    this.cachedToken = {
      token: json.access_token,
      expiresAt: Date.now() + (json.expires_in ?? 3500) * 1000,
    };
    return json.access_token;
  }

  async send(
    device: MobileDeviceRecord,
    payload: WebPushPayload,
  ): Promise<{ ok: boolean; invalidToken?: boolean }> {
    if (!this.isConfigured) {
      logger.info(
        { platform: device.platform, title: payload.title },
        "fcm-push: skipped (FCM service account env unset)",
      );
      return { ok: true };
    }

    const accessToken = await this.getAccessToken();
    if (!accessToken) return { ok: false };

    const dataStrings: Record<string, string> = {};
    if (payload.data && typeof payload.data === "object") {
      for (const [k, v] of Object.entries(payload.data as Record<string, unknown>)) {
        if (v !== undefined && v !== null) {
          dataStrings[k] = typeof v === "string" ? v : JSON.stringify(v);
        }
      }
    }

    const isMessage = dataStrings.type === "MESSAGE";
    const convTag = isMessage && dataStrings.conversationId ? `conv_${dataStrings.conversationId}` : undefined;

    const res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(this.projectId)}/messages:send`,
      {
        method: "POST",
        signal: AbortSignal.timeout(15000),
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: {
            token: device.token,
            notification: { title: payload.title, body: payload.body },
            android: {
              priority: isMessage ? "HIGH" : "NORMAL",
              notification: {
                channel_id: isMessage ? "xhare_messages" : "xhare_activity",
                icon: "ic_notification",
                color: "#FE2C55",
                ...(convTag ? { tag: convTag } : {}),
              },
            },
            data: dataStrings,
          },
        }),
      },
    );

    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      // INVALID_ARGUMENT may describe a malformed payload, so it must not
      // remove a perfectly valid device token.
      const invalidToken = bodyText.includes('"UNREGISTERED"');
      logger.warn({ status: res.status, invalidToken }, "fcm-push: delivery error");
      return { ok: false, invalidToken };
    }

    return { ok: true };
  }
}
