import { createSign } from "node:crypto";
import * as nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import * as webpush from "web-push";
import { env } from "../env";
import { logger } from "../logger";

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
      logger.info({ endpoint: subscription.endpoint, title: payload.title }, "web-push: skipped (no VAPID keys)");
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
    const host = process.env.SMTP_HOST || "smtp.zoho.com";
    const port = Number(process.env.SMTP_PORT || "465");
    const secure = process.env.SMTP_SECURE !== "false";
    const user = process.env.SMTP_USER || "";
    const pass = process.env.SMTP_PASS || "";
    this.fromAddress = process.env.SMTP_FROM || "Xhare <noreply@xhare.cc>";

    if (user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
      });
    }
  }

  async sendDigest(to: string, subject: string, html: string): Promise<void> {
    if (!this.transporter) {
      logger.info({ to, subject }, "email-digest: log mode (SMTP_PASS not configured)");
      return;
    }

    await this.transporter.sendMail({
      from: this.fromAddress,
      to,
      subject: `[Xhare] ${subject}`,
      html: `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#0a0a0c;color:#ffffff;border-radius:12px;">
        <h2 style="margin-top:0;">${subject}</h2>
        <p style="color:#d1d5db;line-height:1.6;">${html}</p>
        <hr style="border:none;border-top:1px solid #262626;margin:24px 0;" />
        <p style="font-size:12px;color:#9ca3af;">Xhare · xhare.cc</p>
      </div>`,
    });
  }
}

export const StubWebPushProvider = VapidWebPushProvider;
export const StubEmailDigestProvider = SmtpEmailDigestProvider;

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
  private readonly projectId = (process.env.FCM_PROJECT_ID || "").trim();
  private readonly clientEmail = (process.env.FCM_CLIENT_EMAIL || "").trim();
  private readonly privateKey = (process.env.FCM_PRIVATE_KEY || "").replace(/\\n/g, "\n").trim();
  private cachedToken: { token: string; expiresAt: number } | null = null;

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

    const res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(this.projectId)}/messages:send`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: {
            token: device.token,
            notification: { title: payload.title, body: payload.body },
            data: dataStrings,
          },
        }),
      },
    );

    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      const invalidToken =
        res.status === 404 ||
        bodyText.includes("UNREGISTERED") ||
        bodyText.includes("INVALID_ARGUMENT");
      logger.warn({ status: res.status, invalidToken }, "fcm-push: delivery error");
      return { ok: false, invalidToken };
    }

    return { ok: true };
  }
}
