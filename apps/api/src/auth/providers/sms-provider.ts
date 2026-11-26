import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

/**
 * SMS delivery abstraction. Dispatches OTP & security messages via Text.lk API v3
 * (`TEXTLK_API_TOKEN`), with a non-blocking console fallback when unconfigured.
 */
export interface SmsProvider {
  sendVerificationCode(phone: string, code: string): Promise<{ ok: boolean; provider: string; uid?: string }>;
}

/** Formats local Sri Lankan numbers (`07XXXXXXXX`) and E.164 inputs cleanly for Text.lk (`947XXXXXXXX`). */
export function normalizePhoneForTextLk(raw: string): string {
  const digits = raw.replace(/[^\d]/g, "");
  if (digits.startsWith("0") && digits.length === 10) {
    return `94${digits.slice(1)}`;
  }
  if (digits.startsWith("94") && digits.length === 11) {
    return digits;
  }
  if (digits.length === 9 && digits.startsWith("7")) {
    return `94${digits}`;
  }
  return digits;
}

@Injectable()
export class TextLkSmsProvider implements SmsProvider {
  private readonly logger = new Logger(TextLkSmsProvider.name);

  constructor(private readonly config: ConfigService) {}

  async sendVerificationCode(
    phone: string,
    code: string,
  ): Promise<{ ok: boolean; provider: string; uid?: string }> {
    const token = this.config.get<string>("TEXTLK_API_TOKEN", "").trim();
    const senderId = this.config.get<string>("TEXTLK_SENDER_ID", "ELART").trim() || "ELART";
    const recipient = normalizePhoneForTextLk(phone);

    if (!token) {
      this.logger.log(`[sms:dev] OTP code ${code} -> ${recipient}`);
      return { ok: true, provider: "console" };
    }

    const res = await fetch("https://app.text.lk/api/v3/sms/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        recipient,
        sender_id: senderId,
        type: "plain",
        message: `Xhare Security Code: ${code}. Valid for 10 minutes. Do not share this code.`,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      status?: string;
      message?: string;
      data?: { uid?: string; status?: string };
    };

    if (!res.ok || data?.status !== "success") {
      const msg = data?.message || `Text.lk error (HTTP ${res.status})`;
      this.logger.error(`Text.lk SMS failed to ${recipient}: ${msg}`);
      throw new Error(msg);
    }

    this.logger.log(
      `Text.lk SMS delivered to ${recipient} via "${senderId}" (uid=${data.data?.uid ?? "ok"})`,
    );
    return { ok: true, provider: "Text.lk", uid: data.data?.uid };
  }
}

export const MockSmsProvider = TextLkSmsProvider;
