import { cn } from '@/lib/utils';

interface LogoProps {
  size?: number;
  wordmark?: boolean;
  showIcon?: boolean;
  className?: string;
}

/**
 * Xhare brand header: renders the pixel-dissolving X mark from public assets
 * (automatically switching dark/light variant via CSS theme tokens) alongside
 * the crisp Xhare wordmark.
 */
export function Logo({ size = 28, wordmark = true, showIcon = true, className }: LogoProps) {
  return (
    <span
      className={cn('inline-flex items-center select-none', showIcon && wordmark ? 'gap-0.5' : 'gap-2', className)}
      aria-label="Xhare"
    >
      {showIcon && (
        <span
          className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg"
          style={{ width: size, height: size }}
        >
          <img
            src="/images/logo-dark.png"
            alt=""
            width={size}
            height={size}
            className="xhare-logo-dark h-full w-full object-contain"
          />
          <img
            src="/images/logo.png"
            alt=""
            width={size}
            height={size}
            className="xhare-logo-light h-full w-full object-contain"
          />
        </span>
      )}
      {wordmark && (
        <span
          className="text-xl font-black tracking-[0.06em] text-fg transition-opacity hover:opacity-90"
          data-text="Xhare"
        >
          {showIcon ? (
            <>
              <span className="sr-only">X</span>
              <span>HARE</span>
            </>
          ) : (
            'XHARE'
          )}
        </span>
      )}
    </span>
  );
}
