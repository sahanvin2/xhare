import { createHash } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export interface PayhereCheckoutParams {
  orderId: string;
  items: string;
  amount: number;
  currency: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  address?: string;
  city?: string;
  country?: string;
  returnUrl: string;
  cancelUrl: string;
  notifyUrl: string;
  recurrence?: string;
  duration?: string;
  preapprove?: boolean;
  custom1?: string;
  custom2?: string;
}

export interface PayhereNotifyPayload {
  merchant_id?: string;
  order_id?: string;
  payment_id?: string;
  payhere_amount?: string;
  payhere_currency?: string;
  status_code?: string;
  md5sig?: string;
  method?: string;
  status_message?: string;
  custom_1?: string;
  custom_2?: string;
  recurring?: string;
  subscription_id?: string;
  customer_token?: string;
}

@Injectable()
export class PayhereService {
  private readonly logger = new Logger(PayhereService.name);
  private cachedToken: { token: string; expiresAt: number } | null = null;

  constructor(private readonly config: ConfigService) {}

  get sandbox(): boolean {
    return this.config.get<string>("PAYHERE_SANDBOX", "true") !== "false";
  }

  get merchantId(): string {
    return this.config.get<string>("PAYHERE_MERCHANT_ID", "1239477");
  }

  get merchantSecret(): string {
    return this.config.get<string>("PAYHERE_MERCHANT_SECRET", "");
  }

  get appId(): string {
    return this.config.get<string>("PAYHERE_APP_ID", "");
  }

  get appSecret(): string {
    return this.config.get<string>("PAYHERE_APP_SECRET", "");
  }

  get baseUrl(): string {
    return this.sandbox ? "https://sandbox.payhere.lk" : "https://www.payhere.lk";
  }

  /**
   * PayHere Checkout MD5 Signature Formula:
   * MD5(merchant_id + order_id + amountFormatted + currency + MD5(merchant_secret).toUpperCase()).toUpperCase()
   */
  generateHash(orderId: string, amount: number, currency: string): string {
    const formattedAmount = amount.toFixed(2);
    const secretMd5 = this.md5Upper(this.merchantSecret);
    return this.md5Upper(`${this.merchantId}${orderId}${formattedAmount}${currency}${secretMd5}`);
  }

  /**
   * PayHere Server Notification (`notify_url`) Verification Formula:
   * MD5(merchant_id + order_id + payhere_amount + payhere_currency + status_code + MD5(merchant_secret).toUpperCase()).toUpperCase()
   */
  verifyNotifySignature(payload: PayhereNotifyPayload): boolean {
    if (
      !payload.merchant_id ||
      !payload.order_id ||
      !payload.payhere_amount ||
      !payload.payhere_currency ||
      payload.status_code === undefined ||
      !payload.md5sig ||
      !this.merchantSecret
    ) {
      return false;
    }
    if (payload.merchant_id !== this.merchantId) {
      return false;
    }
    const secretMd5 = this.md5Upper(this.merchantSecret);
    const localSig = this.md5Upper(
      `${payload.merchant_id}${payload.order_id}${payload.payhere_amount}${payload.payhere_currency}${payload.status_code}${secretMd5}`,
    );
    return localSig === payload.md5sig.toUpperCase();
  }

  buildClientPaymentPayload(params: PayhereCheckoutParams): Record<string, unknown> {
    const hash = params.preapprove
      ? this.generateHash(params.orderId, params.amount, params.currency)
      : this.generateHash(params.orderId, params.amount, params.currency);

    const payload: Record<string, unknown> = {
      sandbox: this.sandbox,
      merchant_id: this.merchantId,
      return_url: params.returnUrl,
      cancel_url: params.cancelUrl,
      notify_url: params.notifyUrl,
      order_id: params.orderId,
      items: params.items,
      amount: params.amount.toFixed(2),
      currency: params.currency,
      hash,
      first_name: params.firstName,
      last_name: params.lastName,
      email: params.email,
      phone: params.phone || "+94770000000",
      address: params.address || "No. 1, Galle Road",
      city: params.city || "Colombo",
      country: params.country || "Sri Lanka",
    };

    if (params.recurrence) payload.recurrence = params.recurrence;
    if (params.duration) payload.duration = params.duration;
    if (params.preapprove) payload.preapprove = true;
    if (params.custom1) payload.custom_1 = params.custom1;
    if (params.custom2) payload.custom_2 = params.custom2;

    return payload;
  }

  /**
   * Obtains a PayHere Merchant API OAuth Bearer token using App ID & App Secret
   * (`POST /merchant/v1/oauth/token`).
   */
  async getOAuthAccessToken(): Promise<string | null> {
    if (!this.appId || !this.appSecret) return null;
    if (this.cachedToken && Date.now() < this.cachedToken.expiresAt - 60_000) {
      return this.cachedToken.token;
    }

    try {
      const auth = Buffer.from(`${this.appId}:${this.appSecret}`, "utf8").toString("base64");
      const res = await fetch(`${this.baseUrl}/merchant/v1/oauth/token`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "Xhare-API/1.0 (+https://xhare.cc)",
        },
        body: "grant_type=client_credentials",
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        this.logger.warn(`PayHere OAuth token error (${res.status}): ${text}`);
        return null;
      }
      const data = (await res.json()) as { access_token?: string; expires_in?: number };
      if (!data.access_token) return null;
      this.cachedToken = {
        token: data.access_token,
        expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
      };
      return data.access_token;
    } catch (err) {
      this.logger.warn(`PayHere OAuth fetch failed: ${String(err)}`);
      return null;
    }
  }

  /**
   * Queries PayHere Retrieval API (`/merchant/v1/payment/search?order_id=...`)
   * to verify server-side payment status when running against live PayHere servers.
   */
  async lookupPaymentByOrderId(orderId: string): Promise<{ status: string; paymentId?: string; method?: string; raw?: unknown } | null> {
    const token = await this.getOAuthAccessToken();
    if (!token) return null;

    try {
      const res = await fetch(
        `${this.baseUrl}/merchant/v1/payment/search?order_id=${encodeURIComponent(orderId)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "User-Agent": "Xhare-API/1.0 (+https://xhare.cc)",
          },
        },
      );
      if (!res.ok) return null;
      const json = (await res.json()) as {
        status?: number;
        data?: Array<{ payment_id?: number; status?: string; method?: string }>;
      };
      const first = Array.isArray(json.data) ? json.data[0] : undefined;
      if (!first) return null;
      return {
        status: String(first.status ?? ""),
        paymentId: first.payment_id ? String(first.payment_id) : undefined,
        method: first.method,
        raw: first,
      };
    } catch {
      return null;
    }
  }

  /**
   * PayHere Charging API (`POST /merchant/v1/payment/charge`) for stored customer tokens.
   */
  async chargeCustomerToken(params: {
    customerToken: string;
    orderId: string;
    items: string;
    amount: number;
    currency: string;
  }): Promise<{ ok: boolean; paymentId?: string; message?: string }> {
    const token = await this.getOAuthAccessToken();
    if (!token) {
      return { ok: false, message: "PayHere OAuth credentials unavailable." };
    }

    try {
      const res = await fetch(`${this.baseUrl}/merchant/v1/payment/charge`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          type: "PAYMENT",
          order_id: params.orderId,
          items: params.items,
          currency: params.currency,
          amount: Number(params.amount.toFixed(2)),
          customer_token: params.customerToken,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        status?: number;
        msg?: string;
        data?: { payment_id?: number };
      };
      if (res.ok && json.status === 1) {
        return {
          ok: true,
          paymentId: json.data?.payment_id ? String(json.data.payment_id) : undefined,
          message: json.msg,
        };
      }
      return { ok: false, message: json.msg || `PayHere charge failed (${res.status})` };
    } catch (err) {
      return { ok: false, message: String(err) };
    }
  }

  /**
   * Lists PayHere recurring subscriptions via Subscription Manager API.
   */
  async listSubscriptions(): Promise<unknown[]> {
    const token = await this.getOAuthAccessToken();
    if (!token) return [];
    try {
      const res = await fetch(`${this.baseUrl}/merchant/v1/subscription`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return [];
      const json = (await res.json()) as { data?: unknown[] };
      return Array.isArray(json.data) ? json.data : [];
    } catch {
      return [];
    }
  }

  /**
   * Cancels an active PayHere recurring subscription by Subscription ID.
   */
  async cancelSubscription(subscriptionId: string): Promise<{ ok: boolean; message?: string }> {
    const token = await this.getOAuthAccessToken();
    if (!token) return { ok: false, message: "PayHere OAuth unavailable." };
    try {
      const res = await fetch(`${this.baseUrl}/merchant/v1/subscription/cancel`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ subscription_id: subscriptionId }),
      });
      const json = (await res.json().catch(() => ({}))) as { status?: number; msg?: string };
      return { ok: res.ok && json.status === 1, message: json.msg };
    } catch (err) {
      return { ok: false, message: String(err) };
    }
  }

  private md5Upper(value: string): string {
    return createHash("md5").update(value).digest("hex").toUpperCase();
  }
}
