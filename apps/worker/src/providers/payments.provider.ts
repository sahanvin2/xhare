import { logger } from "../logger";

export interface PayoutRequest {
  payoutId: string;
  userId: string;
  amountUsd: number;
  method: string;
  accountRef: string;
}

export interface PaymentResult {
  success: boolean;
  reference?: string;
  failureReason?: string;
}

export interface PaymentsProvider {
  requestPayout(request: PayoutRequest): Promise<PaymentResult>;
  getAvailableBalance(userId: string): Promise<number>;
}

/**
 * Mock payments provider used during development. Every request succeeds with
 * a deterministic reference and a zero balance.
 *
 * Replace with a real payout gateway (Stripe Connect, Payoneer, Tipalti, etc.)
 * that moves funds to the creator's `accountRef` and reports the external
 * reference back for reconciliation in the `Payout` row.
 */
export class MockPaymentsProvider implements PaymentsProvider {
  async requestPayout(request: PayoutRequest): Promise<PaymentResult> {
    logger.info(
      { payoutId: request.payoutId, userId: request.userId, amountUsd: request.amountUsd },
      "payments: mock payout requested",
    );
    return { success: true, reference: `mock-${request.payoutId}` };
  }

  async getAvailableBalance(_userId: string): Promise<number> {
    return 0;
  }
}

let shared: PaymentsProvider | undefined;

/** Return the process-wide payments provider instance. */
export function getPayments(): PaymentsProvider {
  if (!shared) shared = new MockPaymentsProvider();
  return shared;
}