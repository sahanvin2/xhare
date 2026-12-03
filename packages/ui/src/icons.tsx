/* -----------------------------------------------------------------------------
 * Xhare UI — Icon system (Flaticon UIcons)
 * -----------------------------------------------------------------------------
 * Icons render via the Flaticon UIcons webfont. We import the "regular
 * rounded" set (default), the "regular straight" (`rs`) set, and the "solid
 * rounded" set (reserved for filled active states such as a liked heart).
 *
 * Flaticon's free license requires attribution. Add this line in a visible
 * credits/footer area of the application:
 *     Icons by Flaticon (https://www.flaticon.com/uicons)
 *
 * NOTE: Verify each class below exists in the installed
 * `@flaticon/flaticon-uicons` version; substitute the nearest equivalent if a
 * rounded icon is missing (use the `rs` straight set as a fallback).
 * --------------------------------------------------------------------------- */

// Stylesheet import paths reflect the `@flaticon/flaticon-uicons` v3 layout:
//   - css/regular/rounded.css   -> uicons-regular-rounded
//   - css/regular/straight.css  -> uicons-regular-straight
//   - css/solid/rounded.css     -> uicons-solid-rounded
// If a different major version is installed, adjust these subpaths accordingly.
import '@flaticon/flaticon-uicons/css/regular/rounded.css';
import '@flaticon/flaticon-uicons/css/regular/straight.css';
import '@flaticon/flaticon-uicons/css/solid/rounded.css';
import '@flaticon/flaticon-uicons/css/brands/all.css';

import { forwardRef } from 'react';
import type { CSSProperties, KeyboardEvent, MouseEvent } from 'react';
import { clsx } from 'clsx';

/**
 * Central map of semantic icon names to Flaticon UIcon glyph classes.
 * Swapping a glyph in one place updates every usage across the app.
 */
export const iconMap = {
  home: 'fi-rr-home',
  discover: 'fi-rr-compass',
  explore: 'fi-rr-compass',
  following: 'fi-rr-users',
  friends: 'fi-rr-user-friends',
  posts: 'fi-rr-document-signed',
  article: 'fi-rr-book-alt',
  communities: 'fi-rr-users-alt',
  collab: 'fi-rr-handshake',
  discussion: 'fi-rr-comments',
  mapPin: 'fi-rr-marker',
  upload: 'fi-rr-plus',
  inbox: 'fi-rr-envelope',
  messages: 'fi-rr-paper-plane',
  notifications: 'fi-rr-bell',
  search: 'fi-rr-search',
  profile: 'fi-rr-user',
  live: 'fi-rr-video-camera',
  video: 'fi-rr-video-camera',
  like: 'fi-rr-heart',
  liked: 'fi-sr-heart',
  comment: 'fi-rr-comment',
  share: 'fi-rr-share',
  save: 'fi-rr-bookmark',
  saved: 'fi-sr-bookmark',
  music: 'fi-rr-music',
  musicAlt: 'fi-rr-music-alt',
  headphones: 'fi-rr-headphones',
  shuffle: 'fi-rr-shuffle',
  repeat: 'fi-rr-arrows-repeat',
  stepForward: 'fi-rr-step-forward',
  stepBackward: 'fi-rr-step-backward',
  listMusic: 'fi-rr-list-music',
  waveform: 'fi-rr-waveform',
  gamepad: 'fi-rr-gamepad',
  dice: 'fi-rr-dice-d6',
  trophy: 'fi-rr-trophy',
  bazaar: 'fi-rr-shop',
  car: 'fi-rr-car',
  chess: 'fi-rr-chess',
  brain: 'fi-rr-brain',
  bolt: 'fi-rr-bolt',
  settings: 'fi-rr-settings',
  more: 'fi-rr-menu-dots',
  flag: 'fi-rr-flag',
  report: 'fi-rr-flag',
  shield: 'fi-rr-shield-check',
  play: 'fi-rr-play',
  pause: 'fi-rr-pause',
  volume: 'fi-rr-volume',
  mute: 'fi-rr-volume-mute',
  fullscreen: 'fi-rr-expand',
  compress: 'fi-rr-compress',
  rotate: 'fi-rr-rotate-right',
  arrowUp: 'fi-rr-arrow-up',
  arrowDown: 'fi-rr-arrow-down',
  gift: 'fi-rr-gift',
  analytics: 'fi-rr-chart-histogram',
  wallet: 'fi-rr-wallet',
  lock: 'fi-rr-lock',
  moon: 'fi-rr-moon',
  sun: 'fi-rr-sun',
  globe: 'fi-rr-globe',
  trash: 'fi-rr-trash',
  edit: 'fi-rr-edit',
  check: 'fi-rr-check',
  close: 'fi-rr-cross',
  chevronDown: 'fi-rr-angle-down',
  chevronRight: 'fi-rr-angle-right',
  chevronLeft: 'fi-rr-angle-left',
  back: 'fi-rr-arrow-left',
  shareNodes: 'fi-rr-share',
  copy: 'fi-rr-copy',
  qr: 'fi-rr-qrcode',
  qrScan: 'fi-rr-qr-scan',
  codeEmbed: 'fi-rr-code-simple',
  whatsapp: 'fi-brands-whatsapp',
  telegram: 'fi-brands-telegram',
  twitterX: 'fi-brands-twitter-alt',
  shareSquare: 'fi-rr-share-square',
  sendMessage: 'fi-rr-paper-plane-launch',
  radar: 'fi-rr-radar-monitoring-track',
  chartLine: 'fi-rr-chart-line-up',
  chartMixed: 'fi-rr-chart-mixed',
  invoice: 'fi-rr-file-invoice-dollar',
  videoFile: 'fi-rr-file-video',
  userGear: 'fi-rr-user-gear',
  megaphone: 'fi-rr-megaphone',
  laptop: 'fi-rr-laptop',
  mobile: 'fi-rr-mobile-notch',
  cpu: 'fi-rr-microchip',
  battery: 'fi-rr-battery-full',
  download: 'fi-rr-download',
  send: 'fi-rr-paper-plane',
  image: 'fi-rr-picture',
  gif: 'fi-rr-gift-card',
  emoji: 'fi-rr-smile',
  mic: 'fi-rr-microphone',
  camera: 'fi-rr-camera',
  link: 'fi-rr-link',
  block: 'fi-rr-ban',
  eye: 'fi-rr-eye',
  eyeOff: 'fi-rr-eye-crossed',
  history: 'fi-rr-time-past',
  pin: 'fi-rr-thumbtack',
  repost: 'fi-rr-refresh',
  duet: 'fi-rr-duplicate',
  stitch: 'fi-rr-scissors',
  calendar: 'fi-rr-calendar',
  clock: 'fi-rr-clock',
  heart: 'fi-rr-heart',
  sparkles: 'fi-rr-stars',
  verified: 'fi-rr-badge-check',
  warning: 'fi-rr-exclamation',
  info: 'fi-rr-info',
  logout: 'fi-rr-exit',
  help: 'fi-rr-interrogation',
  keyboard: 'fi-rr-keyboard',
  language: 'fi-rr-language',
  grid: 'fi-rr-apps',
  list: 'fi-rr-list',
  playCircle: 'fi-rr-play-circle',
  filter: 'fi-rr-filter',
  sort: 'fi-rr-sort',
  dot: 'fi-rr-circle-small',
  chevronUp: 'fi-rr-angle-up',
  plus: 'fi-rr-plus',
  minus: 'fi-rr-minus',
  wifi: 'fi-rr-wifi',
  muteChat: 'fi-rr-comment-slash',
  cookie: 'fi-rr-cookie',
  cookieAlt: 'fi-rr-cookie-alt',
  // Bunny, animal & themed Flaticon UIcons (https://www.flaticon.com/search?word=bunny&weight=regular&type=uicon)
  bunny: 'fi-rr-rabbit',
  rabbit: 'fi-rr-rabbit',
  rabbitFast: 'fi-rr-rabbit-fast',
  carrot: 'fi-rr-carrot',
  paw: 'fi-rr-paw',
  pawHeart: 'fi-rr-paw-heart',
  pawClaws: 'fi-rr-paw-claws',
  crown: 'fi-rr-crown',
  flame: 'fi-rr-flame',
  star: 'fi-rr-star',
  wand: 'fi-rr-magic-wand',
  faceSmileHearts: 'fi-rr-face-smile-hearts',
  faceParty: 'fi-rr-face-party',
  cupcake: 'fi-rr-cupcake',
  coins: 'fi-rr-coins',
  giftRose: 'fi-rr-flower-tulip',
  giftCoffee: 'fi-rr-mug-hot',
  giftCupcake: 'fi-rr-cupcake',
  giftStar: 'fi-rr-bonus-star',
  giftRocket: 'fi-rr-rocket-lunch',
  giftCrown: 'fi-rr-crown',
  giftDiamond: 'fi-rr-diamond',
  giftPlanet: 'fi-rr-planet-ringed',
  brandGoogle: 'fi-brands-google',
  brandApple: 'fi-brands-apple',
  brandFacebook: 'fi-brands-facebook',
  brandTwitter: 'fi-brands-twitter-alt',
  brandTikTok: 'fi-brands-tik-tok',
} as const;

/** Union of every semantic icon name available to the `Icon` component. */
export type IconName = keyof typeof iconMap;

export type IconSize = 'sm' | 'md' | 'lg' | 'xl';

const sizeClasses: Record<IconSize, string> = {
  sm: 'text-[16px]',
  md: 'text-[20px]',
  lg: 'text-[24px]',
  xl: 'text-[32px]',
};

/**
 * Custom raster/vector mask icons (e.g. custom brand or requested asset icons).
 * Uses CSS mask-image so they automatically inherit `currentColor` (matching
 * active, hover, dark mode and light mode text colors) while remaining scale-proportional.
 */
export const customMaskIcons: Partial<Record<IconName, string>> = {
  explore: '/navigation.png',
  discover: '/navigation.png',
  friends: '/high-five-celebration-yes.png',
};

export interface IconProps {
  /** Semantic icon name (see `iconMap`). */
  name: IconName;
  /** Preset size, or a numeric pixel size that overrides presets. */
  size?: IconSize | number;
  /** Additional classes merged onto the `<i>` element. */
  className?: string;
  /** Force the solid (filled) glyph variant. */
  solid?: boolean;
  /** Alias for `solid`. */
  filled?: boolean;
  /** Optional click handler; makes the icon keyboard-accessible. */
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  /** Accessible label (sets `aria-label` / `role`). */
  label?: string;
  style?: CSSProperties;
}

/**
 * Renders a Flaticon UIcon glyph from the central icon map. Icon-only buttons
 * should pass `label` (or use `IconButton`) so screen readers can announce them.
 */
export const Icon = forwardRef<HTMLElement, IconProps>(function Icon(
  { name, size = 'md', className, solid, filled, onClick, label, style },
  ref,
) {
  const sizeClass = typeof size === 'number' ? undefined : sizeClasses[size];
  const numericStyle: CSSProperties | undefined =
    typeof size === 'number' ? { fontSize: size } : undefined;

  const mergedStyle: CSSProperties | undefined = numericStyle
    ? { ...numericStyle, ...style }
    : style;

  const clickable = Boolean(onClick);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (onClick && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      onClick(event as unknown as MouseEvent<HTMLElement>);
    }
  };

  const ariaProps = clickable
    ? {
        role: 'button' as const,
        tabIndex: 0,
        'aria-label': label ?? name,
      }
    : label
      ? { role: 'img' as const, 'aria-label': label }
      : { 'aria-hidden': true as const };

  const maskUrl = customMaskIcons[name];
  if (maskUrl) {
    const maskStyle: CSSProperties = {
      display: 'inline-block',
      width: '1em',
      height: '1em',
      maskImage: `url(${maskUrl})`,
      WebkitMaskImage: `url(${maskUrl})`,
      maskSize: 'contain',
      WebkitMaskSize: 'contain',
      maskRepeat: 'no-repeat',
      WebkitMaskRepeat: 'no-repeat',
      maskPosition: 'center',
      WebkitMaskPosition: 'center',
      backgroundColor: 'currentColor',
      verticalAlign: '-0.125em',
      flexShrink: 0,
      ...mergedStyle,
    };

    return (
      <i
        ref={ref}
        className={clsx('custom-mask-icon', sizeClass, className)}
        style={maskStyle}
        onClick={onClick}
        onKeyDown={clickable ? handleKeyDown : undefined}
        {...ariaProps}
      />
    );
  }

  let glyphClass: string = iconMap[name];

  if ((solid || filled) && glyphClass.startsWith('fi-rr-')) {
    glyphClass = glyphClass.replace('fi-rr-', 'fi-sr-');
  }

  return (
    <i
      ref={ref}
      className={clsx('fi', glyphClass, sizeClass, className)}
      style={mergedStyle}
      onClick={onClick}
      onKeyDown={clickable ? handleKeyDown : undefined}
      {...ariaProps}
    />
  );
});