'use client';

import { useState } from 'react';
import { Badge, Button, Icon, Modal, useToast } from '@xhare/ui';

import { coinPacks, gifts } from '@/lib/mock/admin';
import type { GiftItem } from '@/lib/mock/admin';
import { useWallet } from '@/lib/store';
import { cn } from '@/lib/utils';

interface GiftModalProps {
  open: boolean;
  onClose: () => void;
  defaultCreatorId?: string;
  defaultCreatorUsername?: string;
  defaultCreatorDisplayName?: string;
  videoId?: string;
  onGiftSent?: (gift: GiftItem, creatorUsername: string, creatorCoins: number) => void;
}

/**
 * Clean Coins & Gifts showcase modal.
 * Coin purchases and gift sending are temporarily paused with a Coming Soon banner.
 */
export function GiftModal({
  open,
  onClose,
  defaultCreatorUsername,
  defaultCreatorDisplayName,
}: GiftModalProps) {
  const toast = useToast();
  const { balanceCoins } = useWallet();

  const [selectedGift, setSelectedGift] = useState<GiftItem>(gifts[0]!);
  const [showCoins, setShowCoins] = useState(false);

  const notifyComingSoon = () => {
    toast.info('Coins & Gifting are coming soon! Stay tuned.');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={showCoins ? 'Xhare Coins' : 'Gifts'}
      description="Explore Xhare coins and creator gifts."
      size="md"
      className="border border-line bg-bg shadow-2xl"
    >
      <div className="space-y-4">
        {/* Balance & Tab Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <Icon name="coins" size="md" className="text-amber-400" />
            <span className="text-xs text-muted">Your balance:</span>
            <span className="text-sm font-bold tabular-nums text-fg">
              {balanceCoins.toLocaleString()} coins
            </span>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShowCoins((prev) => !prev)}
          >
            {showCoins ? 'View Gifts' : 'View Coin Packs'}
          </Button>
        </div>

        {/* Coming Soon Notice */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-400/20 text-amber-400">
              <Icon name="sparkles" size="sm" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-fg">
                {showCoins ? 'Buying Coins — Coming Soon' : 'Sending Gifts — Coming Soon'}
              </p>
              <p className="text-[11px] text-muted">
                Coin recharges and creator gifting are temporarily paused and launching soon.
              </p>
            </div>
          </div>
          <Badge variant="live">Coming Soon</Badge>
        </div>

        {showCoins ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {coinPacks.map((pack) => {
              const total = pack.coins + pack.bonus;
              return (
                <button
                  key={pack.id}
                  type="button"
                  onClick={notifyComingSoon}
                  className="flex flex-col items-center rounded-xl border border-line bg-surface-1 p-3 text-center opacity-80 transition-colors hover:border-amber-400/40"
                >
                  <div className="flex items-center gap-1.5 text-amber-400">
                    <Icon name="coins" size="sm" />
                    <span className="text-base font-bold tabular-nums text-fg">
                      {total.toLocaleString()}
                    </span>
                  </div>
                  {pack.bonus > 0 && (
                    <span className="mt-0.5 text-[11px] font-medium text-accent">
                      +{pack.bonus} bonus
                    </span>
                  )}
                  <span className="mt-2 rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                    Coming soon
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <>
            {(defaultCreatorDisplayName || defaultCreatorUsername) && (
              <div className="flex items-center justify-between rounded-xl border border-line bg-surface-1 px-3.5 py-2 text-xs">
                <span className="text-muted">Creator</span>
                <span className="font-bold text-fg">
                  {defaultCreatorDisplayName || defaultCreatorUsername}
                  {defaultCreatorUsername ? ` (@${defaultCreatorUsername})` : ''}
                </span>
              </div>
            )}

            <div className="grid grid-cols-4 gap-2">
              {gifts.map((gift) => {
                const active = selectedGift.id === gift.id;
                return (
                  <button
                    key={gift.id}
                    type="button"
                    onClick={() => setSelectedGift(gift)}
                    className={cn(
                      'flex flex-col items-center gap-1 rounded-xl border p-2.5 text-center transition-all',
                      active
                        ? 'border-primary bg-primary/10 ring-1 ring-primary'
                        : 'border-line bg-surface-1 hover:bg-surface-2',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-9 w-9 items-center justify-center rounded-full bg-surface-2',
                        gift.color,
                      )}
                    >
                      <Icon name={gift.icon} size="md" />
                    </span>
                    <span className="text-xs font-semibold text-fg">{gift.name}</span>
                    <span className="text-[11px] tabular-nums text-muted">
                      {gift.coins.toLocaleString()} coins
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between rounded-xl border border-line bg-surface-1 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <Icon name={selectedGift.icon} size="sm" className={selectedGift.color} />
                <span className="font-semibold text-fg">{selectedGift.name}</span>
              </div>
              <span className="font-bold tabular-nums text-amber-400">
                {selectedGift.coins.toLocaleString()} coins
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button variant="ghost" onClick={onClose}>
                Close
              </Button>
              <Button variant="secondary" leftIcon="lock" disabled>
                Send Gift · Coming Soon
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
