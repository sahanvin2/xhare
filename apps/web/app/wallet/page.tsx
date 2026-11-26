'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';

import { Badge, Button, EmptyState, FormField, Icon, Modal, Select, controlClass, useToast } from '@xhare/ui';

import { GiftModal } from '@/components/GiftModal';
import { PageShell } from '@/components/PageShell';
import { TimeAgo } from '@/components/TimeAgo';
import { coinPacks, gifts } from '@/lib/mock/admin';
import type { CoinPack } from '@/lib/mock/admin';
import { PAYHERE_SANDBOX_CARDS, launchPayherePopup } from '@/lib/payhere';
import { calculateGiftSplit, useAuth, useWallet } from '@/lib/store';
import { cn } from '@/lib/utils';
import { getApiBase } from '@/lib/api-base';

const LEDGER_SIGN: Record<string, { sign: string; className: string }> = {
  PURCHASE: { sign: '+', className: 'text-success' },
  EARN: { sign: '+', className: 'text-success' },
  BONUS: { sign: '+', className: 'text-success' },
  REFUND: { sign: '+', className: 'text-success' },
  SPEND: { sign: '−', className: 'text-danger' },
  PAYOUT: { sign: '−', className: 'text-warning' },
  PLATFORM_FEE: { sign: '+', className: 'text-accent' },
  AD_REVENUE: { sign: '+', className: 'text-success' },
  PAYOUT_REFUND: { sign: '+', className: 'text-success' },
  ADJUSTMENT: { sign: '−', className: 'text-warning' },
};

const PAYOUT_METHODS = [
  { value: 'Bank Transfer (LankaPay / SWIFT)', label: 'Bank Transfer (LankaPay / SWIFT)' },
  { value: 'PayPal', label: 'PayPal' },
  { value: 'PayHere Merchant Payout', label: 'PayHere Merchant Payout' },
];

/**
 * Xhare Wallet: buy coin packs & recurring auto-renewal via PayHere Popup Checkout,
 * send Flaticon UIcon gifts (60% creator / 40% platform split), inspect ledger, and request payouts.
 */
export default function WalletPage() {
  const toast = useToast();
  const accessToken = useAuth((s) => s.accessToken);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);
  const {
    balanceCoins,
    totalEarnedCoins,
    totalSpentCoins,
    withdrawableEarnedCoins,
    platformRevenueCoins,
    ledger,
    payouts,
    payhereOrders,
    createPayhereCheckout,
    confirmPayhereOrder,
    simulateSandboxPayhere,
    cancelPayhereSubscription,
    requestPayout,
    syncFromApi,
  } = useWallet();

  const [mounted, setMounted] = useState(false);
  const [checkoutPack, setCheckoutPack] = useState<CoinPack | null>(null);
  const [currency, setCurrency] = useState<'USD' | 'LKR'>('USD');
  const [autoRenew, setAutoRenew] = useState(false);
  const [buying, setBuying] = useState(false);
  const [giftModalOpen, setGiftModalOpen] = useState(false);
  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [payoutUsd, setPayoutUsd] = useState('10.00');
  const [payoutMethod, setPayoutMethod] = useState(PAYOUT_METHODS[0]!.value);
  const [accountRef, setAccountRef] = useState('');
  const [payoutSubmitting, setPayoutSubmitting] = useState(false);
  const [payoutPolicy, setPayoutPolicy] = useState<{ minimumUsd: number | null; available: boolean }>({ minimumUsd: null, available: false });
  const isLocalhost =
    mounted &&
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  useEffect(() => {
    setMounted(true);
    void fetch(`${getApiBase()}/wallet/payout-policy`).then((response) => response.json()).then((raw) => {
      const policy = raw.data ?? raw;
      setPayoutPolicy(policy);
      if (policy.minimumUsd) setPayoutUsd(policy.minimumUsd.toFixed(2));
    }).catch(() => {});
    void (async () => {
      const token = accessToken || (await ensureAccessToken());
      await syncFromApi(token);
      if (typeof window !== 'undefined' && (token || isLoggedIn)) {
        const params = new URLSearchParams(window.location.search);
        const status = params.get('payhere');
        const orderId = params.get('order_id');
        if (status === 'completed' && orderId) {
          void confirmPayhereOrder(orderId, token).then((res) => {
            if (res.ok) toast.success(`PayHere payment ${orderId} confirmed!`);
          });
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  const startPayherePackCheckout = async () => {
    if (!checkoutPack) return;
    const token = accessToken || (await ensureAccessToken());
    if (!token && !isLoggedIn) {
      toast.info('Sign in first to launch PayHere Checkout.');
      return;
    }

    setBuying(true);
    const checkout = await createPayhereCheckout({
      kind: 'COIN_PACK',
      packId: `pack-${checkoutPack.coins}`,
      currency,
      autoRenew,
      accessToken: token,
    });

    if (!checkout.ok || !checkout.payment) {
      setBuying(false);
      toast.error(checkout.error ?? 'Failed to initialize PayHere checkout');
      return;
    }

    setCheckoutPack(null);

    try {
      await launchPayherePopup(checkout.payment, {
        onCompleted: async (orderId) => {
          const confirmed = await confirmPayhereOrder(orderId, token);
          setBuying(false);
          if (confirmed.ok) {
            toast.success(
              `PayHere Checkout complete! +${(checkout.coins ?? checkoutPack.coins).toLocaleString()} coins credited.`,
            );
          } else {
            toast.error(confirmed.error ?? 'Payment verification pending');
          }
        },
        onDismissed: () => {
          setBuying(false);
          toast.info('PayHere popup closed before completing payment.');
        },
        onError: (err) => {
          setBuying(false);
          if (isLocalhost) {
            toast.error(`PayHere blocked localhost domain (${err}). Use "Simulate Sandbox (localhost)" or add localhost to PayHere Domains.`);
          } else {
            toast.error(`PayHere error: ${err}`);
          }
        },
      });
    } catch (err) {
      setBuying(false);
      toast.error(err instanceof Error ? err.message : 'Unable to open PayHere popup.');
    }
  };

  const simulateSandboxPackCheckout = async () => {
    if (!checkoutPack) return;
    const token = accessToken || (await ensureAccessToken());
    if (!token && !isLoggedIn) {
      toast.info('Sign in first to simulate Sandbox payment.');
      return;
    }
    setBuying(true);
    const checkout = await createPayhereCheckout({
      kind: 'COIN_PACK',
      packId: `pack-${checkoutPack.coins}`,
      currency,
      autoRenew,
      accessToken: token,
    });
    if (!checkout.ok || !checkout.orderId) {
      setBuying(false);
      toast.error(checkout.error ?? 'Failed to initialize Sandbox order');
      return;
    }
    const sim = await simulateSandboxPayhere(checkout.orderId, token);
    setBuying(false);
    setCheckoutPack(null);
    if (sim.ok) {
      toast.success(
        `Sandbox payment completed! +${(checkout.coins ?? checkoutPack.coins).toLocaleString()} coins credited to your wallet.`,
      );
    } else {
      toast.error(sim.error ?? 'Sandbox simulation failed');
    }
  };

  const handleSaveCardPreapprove = async () => {
    const token = accessToken || (await ensureAccessToken());
    if (!token && !isLoggedIn) {
      toast.info('Sign in first to save a card via PayHere Preapproval.');
      return;
    }
    setBuying(true);
    const checkout = await createPayhereCheckout({
      kind: 'PREAPPROVE',
      currency,
      accessToken: token,
    });
    if (!checkout.ok || !checkout.payment) {
      setBuying(false);
      toast.error(checkout.error ?? 'Could not open PayHere Preapproval.');
      return;
    }
    try {
      await launchPayherePopup(checkout.payment, {
        onCompleted: async (orderId) => {
          await confirmPayhereOrder(orderId, token);
          setBuying(false);
          toast.success('Card preapproved & saved via PayHere for instant gifts & renewals!');
        },
        onDismissed: () => setBuying(false),
        onError: (err) => {
          setBuying(false);
          toast.error(`PayHere preapproval error: ${err}`);
        },
      });
    } catch (err) {
      setBuying(false);
      toast.error(err instanceof Error ? err.message : 'PayHere popup failed.');
    }
  };

  const handlePayoutSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (payoutSubmitting) return;
    setPayoutSubmitting(true);
    const amountUsd = Number(payoutUsd);
    const res = await requestPayout({
      amountUsd,
      method: payoutMethod,
      accountRef: accountRef.trim(),
      accessToken,
    });
    setPayoutSubmitting(false);
    if (!res.ok) {
      toast.error(res.error ?? 'Could not request payout');
      return;
    }
    setPayoutModalOpen(false);
    setAccountRef('');
    toast.success(`Payout request for $${amountUsd.toFixed(2)} submitted!`);
  };

  const shownBalance = mounted ? balanceCoins : 0;
  const shownEarned = mounted ? totalEarnedCoins : 0;
  const shownSpent = mounted ? totalSpentCoins : 0;
  const shownPlatform = mounted ? platformRevenueCoins : 0;
  const shownLedger = mounted ? ledger : [];
  const shownPayouts = mounted ? payouts : [];
  const shownOrders = mounted ? payhereOrders : [];

  return (
    <PageShell className="max-w-[1040px] pb-16">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-fg">Wallet</h1>
            <Badge variant="live">Coming Soon</Badge>
          </div>
          <p className="mt-1 text-sm text-muted">
            View your coin balance, upcoming coin packs, and creator gifts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-1 px-4 py-3">
            <Icon name="coins" size="lg" className="text-amber-400" />
            <div>
              <p className="text-xs text-muted">Coin balance</p>
              <p className="text-xl font-bold tabular-nums text-fg">{shownBalance.toLocaleString()}</p>
            </div>
          </div>
          <Button variant="secondary" leftIcon="gift" onClick={() => setGiftModalOpen(true)}>
            View Gifts
          </Button>
        </div>
      </div>

      {/* Temporary Coming Soon Lock Notice */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/35 bg-gradient-to-r from-amber-400/10 via-surface-1 to-surface-1 px-4 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-400/20 text-amber-400">
            <Icon name="sparkles" size="md" />
          </span>
          <div>
            <p className="text-sm font-bold text-fg">Buying Coins &amp; Sending Gifts — Coming Soon</p>
            <p className="text-xs text-muted">
              Coin purchases and creator gifting are temporarily paused while we finalize payments. You can preview coin packs and gifts below.
            </p>
          </div>
        </div>
        <Badge variant="live">Paused</Badge>
      </div>

      {/* Coin Packs Preview (Temporarily Locked) */}
      <section className="mt-7">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-fg">Coin Packs</h2>
            <p className="text-xs text-muted">
              Recharge options will unlock soon.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {coinPacks.map((pack) => {
            const totalCoins = pack.coins + pack.bonus;
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => toast.info('Buying coins is coming soon!')}
                className="group rounded-xl border border-line bg-surface-1 p-4 text-center opacity-80 transition-all hover:border-amber-400/40"
              >
                <div className="mx-auto mb-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-amber-500/10 text-amber-400">
                  <Icon name="coins" size="md" />
                </div>
                <p className="text-lg font-bold tabular-nums text-fg">{totalCoins.toLocaleString()}</p>
                {pack.bonus > 0 ? (
                  <Badge className="mt-1">+{pack.bonus} bonus</Badge>
                ) : (
                  <span className="mt-1 inline-block text-[11px] text-muted">Starter pack</span>
                )}
                <p className="mt-2 text-xs font-semibold text-muted">Coming soon</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Gifts Catalog (Clean Coins-Only Preview — Zero Split Breakdown) */}
      <section className="mt-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-fg">Gifts</h2>
            <p className="text-xs text-muted">
              Preview available creator gifts — sending gifts launches soon.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          {gifts.map((gift) => (
            <button
              key={gift.id}
              type="button"
              onClick={() => setGiftModalOpen(true)}
              className="group flex flex-col items-center gap-1.5 rounded-xl border border-line bg-surface-1 p-3.5 text-center transition-all hover:border-primary/50 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span
                className={cn(
                  'flex h-11 w-11 items-center justify-center rounded-full bg-surface-2 transition-transform group-hover:scale-110',
                  gift.color,
                )}
              >
                <Icon name={gift.icon} size="lg" />
              </span>
              <span className="text-xs font-semibold text-fg">{gift.name}</span>
              <span className="text-[11px] font-medium tabular-nums text-muted">
                {gift.coins.toLocaleString()} coins
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* PayHere Orders & Auto-Renewal Subscriptions */}
      {shownOrders.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-semibold text-fg">PayHere Orders &amp; Auto-Renewals</h2>
          <div className="divide-y divide-line rounded-xl border border-line bg-surface-1">
            {shownOrders.map((ord) => (
              <div key={ord.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-fg">
                    {ord.orderId} · {ord.kind.replace(/_/g, ' ')}
                    {ord.recurrence && ` (${ord.recurrence})`}
                  </p>
                  <p className="text-xs text-muted">
                    {ord.currency} {ord.amount.toFixed(2)} · {ord.coins.toLocaleString()} coins ·{' '}
                    <TimeAgo iso={ord.createdAt} />
                  </p>
                </div>
                <Badge variant={ord.status === 'PAID' ? 'creator' : 'default'}>{ord.status}</Badge>
                {ord.subscriptionId && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      accessToken &&
                      cancelPayhereSubscription(ord.subscriptionId!, accessToken).then((r) =>
                        toast.info(r.message ?? 'Updated'),
                      )
                    }
                  >
                    Cancel auto-renew
                  </Button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Double-Entry Ledger */}
      <section className="mt-8">
        <h2 className="mb-1 text-lg font-semibold text-fg">Coin ledger</h2>
        <p className="mb-3 text-xs text-muted">
          Double-entry bookkeeping with PayHere order IDs, coin transactions, and running balance.
        </p>

        {shownLedger.length === 0 ? (
          <EmptyState
            icon="wallet"
            title="No coin transactions yet"
            description="Buy a coin pack via PayHere above or send a gift to a creator."
          />
        ) : (
          <div className="divide-y divide-line rounded-xl border border-line bg-surface-1">
            {shownLedger.map((entry) => {
              const meta = LEDGER_SIGN[entry.type] ?? { sign: '', className: 'text-fg' };
              return (
                <div key={entry.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-fg">{entry.reason}</p>
                    <p className="text-xs text-muted">
                      {entry.type} · <TimeAgo iso={entry.createdAt} />
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={cn('text-sm font-bold tabular-nums', meta.className)}>
                      {meta.sign}
                      {Math.abs(entry.amount).toLocaleString()}
                    </p>
                    <p className="text-xs tabular-nums text-muted">Balance {entry.balanceAfter.toLocaleString()}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Payouts */}
      <section className="mt-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-fg">Creator Payouts</h2>
            <p className="text-xs text-muted">Withdrawable earnings: {(withdrawableEarnedCoins ?? 0).toLocaleString()} coins. Minimum payout: LKR 3,000 (100 earned coins = $1.00 USD).</p>
          </div>
          <Button size="sm" variant="secondary" leftIcon="wallet" onClick={() => setPayoutModalOpen(true)}>
            Request payout
          </Button>
        </div>

        {shownPayouts.length === 0 ? (
          <EmptyState
            icon="coins"
            title="No payouts requested"
            description="Payouts require at least LKR 3,000 in withdrawable earnings. Purchased coins are excluded."
          />
        ) : (
          <div className="divide-y divide-line rounded-xl border border-line bg-surface-1">
            {shownPayouts.map((payout) => (
              <div key={payout.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-fg">
                    ${payout.amount.toFixed(2)} {payout.currency}
                  </p>
                  <p className="text-xs text-muted">
                    {payout.method} · <TimeAgo iso={payout.createdAt} />
                  </p>
                </div>
                <Badge variant={payout.status === 'PAID' ? 'creator' : 'default'}>{payout.status}</Badge>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* PayHere Checkout Modal */}
      <Modal
        open={checkoutPack !== null}
        onClose={() => setCheckoutPack(null)}
        title="PayHere Secure Checkout"
        description={`Merchant ID #1239477 · Sandbox Popup · ${autoRenew ? 'Recurring Monthly Auto-Renewal' : 'One-Time Payment'}`}
        className="border border-line bg-bg shadow-2xl"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2 w-full">
            <Button variant="ghost" onClick={() => setCheckoutPack(null)}>Cancel</Button>
            {isLocalhost && (
              <Button variant="secondary" disabled={buying} onClick={simulateSandboxPackCheckout}>
                {buying ? 'Processing...' : 'Simulate Sandbox (localhost)'}
              </Button>
            )}
            <Button variant="primary" disabled={buying} onClick={startPayherePackCheckout}>
              {buying
                ? 'Launching PayHere...'
                : `Pay ${
                    currency === 'LKR'
                      ? `Rs. ${Math.round(Number(checkoutPack?.priceUsd ?? 0) * 300).toLocaleString()}`
                      : `$${checkoutPack?.priceUsd ?? '0.00'}`
                  } with PayHere`}
            </Button>
          </div>
        }
      >
        {checkoutPack && (
          <div className="space-y-3">
            <div className="space-y-2 rounded-xl border border-line bg-surface-2 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted">Base pack</span>
                <span className="font-semibold text-fg">{checkoutPack.coins.toLocaleString()} coins</span>
              </div>
              {checkoutPack.bonus > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-muted">Pack bonus</span>
                  <span className="font-semibold text-success">+{checkoutPack.bonus.toLocaleString()}</span>
                </div>
              )}
              {autoRenew && (
                <div className="flex items-center justify-between">
                  <span className="text-muted">Auto-renew bonus (+10%)</span>
                  <span className="font-semibold text-accent">
                    +{Math.round((checkoutPack.coins + checkoutPack.bonus) * 0.1).toLocaleString()}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between border-t border-line pt-2 font-bold text-fg">
                <span>Total coins credited</span>
                <span>
                  {(
                    checkoutPack.coins +
                    checkoutPack.bonus +
                    (autoRenew ? Math.round((checkoutPack.coins + checkoutPack.bonus) * 0.1) : 0)
                  ).toLocaleString()}{' '}
                  coins
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-line bg-surface-1 p-3 text-xs text-muted">
              <p className="font-semibold text-fg">PayHere Sandbox Test Cards (use inside popup):</p>
              <ul className="mt-1.5 space-y-1">
                {PAYHERE_SANDBOX_CARDS.map((card) => (
                  <li key={card.number} className="flex justify-between">
                    <span>{card.brand}</span>
                    <code className="font-mono text-fg">{card.number}</code>
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 text-[11px]">Use any future expiry (e.g. 12/29) &amp; any 3-digit CVV.</p>
              {isLocalhost && (
                <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                  <strong>Localhost Notice:</strong> Merchant #1239477 authorizes{' '}
                  <code>https://xhare.cc</code>. To test on localhost without editing PayHere Portal
                  Integrations -&gt; Domains, click <strong>Simulate Sandbox (localhost)</strong> below.
                </p>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Payout Modal */}
      <Modal
        open={payoutModalOpen}
        onClose={() => setPayoutModalOpen(false)}
        title="Request Creator Payout"
        description={`Withdraw earned revenue. Minimum: LKR 3,000${payoutPolicy.minimumUsd ? ` (USD ${payoutPolicy.minimumUsd.toFixed(2)})` : '; settlement rate pending'}.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPayoutModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="payout-req-form" disabled={payoutSubmitting || !payoutPolicy.available || (withdrawableEarnedCoins ?? 0) < Math.ceil((payoutPolicy.minimumUsd ?? Infinity) * 100)}>Submit payout request</Button>
          </>
        }
      >
        <form id="payout-req-form" onSubmit={handlePayoutSubmit} className="space-y-3">
          <FormField label="Amount (USD)" htmlFor="payout-usd" required>
            <input
              id="payout-usd"
              type="number"
              min={payoutPolicy.minimumUsd ?? 0.01}
              max={(withdrawableEarnedCoins ?? 0) / 100}
              step="0.01"
              value={payoutUsd}
              onChange={(e) => setPayoutUsd(e.target.value)}
              className={controlClass}
            />
          </FormField>
          <FormField label="Payout method" htmlFor="payout-method">
            <Select
              id="payout-method"
              value={payoutMethod}
              options={PAYOUT_METHODS}
              onChange={setPayoutMethod}
              aria-label="Payout method"
            />
          </FormField>
          <FormField label="Account reference / email" htmlFor="payout-ref" required>
            <input
              id="payout-ref"
              value={accountRef}
              onChange={(e) => setAccountRef(e.target.value)}
              placeholder="e.g. bank account or email"
              className={controlClass}
              required
            />
          </FormField>
        </form>
      </Modal>

      {/* Flaticon Gift & Split Modal */}
      <GiftModal open={giftModalOpen} onClose={() => setGiftModalOpen(false)} />
    </PageShell>
  );
}
