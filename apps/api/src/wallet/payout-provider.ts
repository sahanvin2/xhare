import { Injectable } from "@nestjs/common";

/** Result of a payout attempt. */
export interface PayoutResult {
  status: "PENDING" | "PROCESSING" | "PAID" | "FAILED";
  referenceId?: string;
  failureReason?: string;
}

/**
 * Payout provider abstraction. The real implementation integrates a payment
 * rail (Stripe/PayPal/Treasury) and moves real money; the mock returns a
 * deterministic `PENDING` result so the API surface stays complete.
 */
export interface PayoutProvider {
  submit(amountUsd: number, method: string, accountRef?: string): Promise<PayoutResult>;
}

/** Mock payout provider used in development and without payment credentials. */
@Injectable()
export class MockPayoutProvider implements PayoutProvider {
  async submit(_amountUsd: number, _method: string, _accountRef?: string): Promise<PayoutResult> {
    return { status: "PENDING", referenceId: `mock-${Date.now()}` };
  }
}