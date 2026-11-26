'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge, Button } from '@xhare/ui';
import { DonutSplitChart } from '@/components/AdminCharts';
import { StatCard } from '@/components/StatCard';
import { adminFetch, useAdminToken } from '@/lib/admin-api';
import { timeAgo } from '@/lib/utils';

interface FinanceResponse {
  summary: {
    totalOrders: number;
    paidOrders: number;
    activeAutoRenews: number;
    creatorShareCoins: number;
    platformShareCoins: number;
  };
  orders: Array<{
    id: string;
    orderId: string;
    kind: string;
    coins: number;
    amount: number;
    currency: string;
    status: string;
    method: string | null;
    payherePaymentId: string | null;
    subscriptionId: string | null;
    createdAt: string;
    user: { username: string; displayName: string };
  }>;
  ledger: Array<{
    id: string;
    type: string;
    amount: number;
    reason: string | null;
    createdAt: string;
    user: { username: string; displayName: string };
  }>;
}

export default function AdminFinancePage() {
  const token = useAdminToken();
  const [data, setData] = useState<FinanceResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await adminFetch<FinanceResponse>('/admin/finance', token);
      setData(res);
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const s = data?.summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-fg">Revenue, PayHere Orders &amp; Invoices</h1>
          <p className="text-sm text-muted">
            PayHere coin pack checkouts, recurring monthly auto-renewals, direct gifts (60% creator / 40% platform), and ledger audit.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/announcements">
            <Button size="sm" variant="secondary" leftIcon="inbox">
              Inspect Invoice Emails
            </Button>
          </Link>
          <Button size="sm" onClick={load} loading={loading}>
            Refresh
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Paid PayHere Orders" value={s?.paidOrders ?? 0} icon="invoice" trend={`of ${s?.totalOrders ?? 0} total`} />
        <StatCard label="Auto-Renew Subscriptions" value={s?.activeAutoRenews ?? 0} icon="repost" trend="Monthly billing passes" />
        <StatCard label="Creator Earnings (60%)" value={`${(s?.creatorShareCoins ?? 0).toLocaleString()} coins`} icon="coins" />
        <StatCard label="Platform Revenue (40%)" value={`${(s?.platformShareCoins ?? 0).toLocaleString()} coins`} icon="analytics" />
      </div>

      {s && (
        <DonutSplitChart
          title="Creator Payouts vs Platform Fee Share"
          segments={[
            { label: 'Creator Share (60%)', value: s.creatorShareCoins, color: '#34d399' },
            { label: 'Platform Revenue (40%)', value: s.platformShareCoins, color: '#fe2c55' },
          ]}
        />
      )}

      <section className="overflow-x-auto rounded-xl border border-line bg-surface-1 p-4">
        <h2 className="mb-3 text-sm font-semibold text-fg">PayHere Transactions</h2>
        {!data || data.orders.length === 0 ? (
          <p className="text-sm text-muted">No PayHere transactions recorded yet.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line text-muted">
                <th className="py-2 pr-3">Order ID</th>
                <th className="py-2 pr-3">Customer</th>
                <th className="py-2 pr-3">Kind</th>
                <th className="py-2 pr-3">Amount</th>
                <th className="py-2 pr-3">Coins</th>
                <th className="py-2 pr-3">Method</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.orders.map((o) => (
                <tr key={o.id}>
                  <td className="py-2 pr-3 font-mono text-fg">{o.orderId}</td>
                  <td className="py-2 pr-3 text-fg">@{o.user.username}</td>
                  <td className="py-2 pr-3 text-muted">{o.kind}</td>
                  <td className="py-2 pr-3 font-bold text-fg">
                    {o.currency} {o.amount.toFixed(2)}
                  </td>
                  <td className="py-2 pr-3 text-amber-400">{o.coins.toLocaleString()}</td>
                  <td className="py-2 pr-3 text-muted">{o.method || 'PAYHERE'}</td>
                  <td className="py-2 pr-3">
                    <Badge variant={o.status === 'PAID' ? 'creator' : 'default'}>{o.status}</Badge>
                  </td>
                  <td className="py-2 text-muted">{timeAgo(o.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="overflow-x-auto rounded-xl border border-line bg-surface-1 p-4">
        <h2 className="mb-3 text-sm font-semibold text-fg">Global Coin Ledger</h2>
        {!data || data.ledger.length === 0 ? (
          <p className="text-sm text-muted">No coin ledger movements yet.</p>
        ) : (
          <div className="space-y-2">
            {data.ledger.slice(0, 20).map((entry) => (
              <div key={entry.id} className="flex items-center justify-between gap-3 rounded-lg bg-surface-2 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-fg">
                    @{entry.user.username} · {entry.reason || entry.type}
                  </p>
                  <p className="text-muted">
                    {entry.type} · {timeAgo(entry.createdAt)}
                  </p>
                </div>
                <span className={entry.amount >= 0 ? 'font-bold text-emerald-400' : 'font-bold text-rose-400'}>
                  {entry.amount >= 0 ? `+${entry.amount}` : entry.amount}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
