# @xhare/ui

Design system and UI kit for **Xhare** (`xhare.cc`) — a TikTok-like,
YouTube-like social video platform. Dark and bold with pink-red accents, and an
original implementation.

## Install

```bash
pnpm add @xhare/ui
```

The package is published as TypeScript source (transpiled by the consumer, e.g.
Next.js `transpilePackages` + Turborepo). No build step is included.

## Setup

1. **Design tokens.** Import the global stylesheet once in your app root:

   ```ts
   import '@xhare/ui/styles.css';
   ```

   This defines the CSS variables (`--bg`, `--surface-1`, `--surface-2`,
   `--text`, `--text-muted`, `--border`, `--primary`, `--accent`, `--success`,
   `--warning`, `--danger`, radii, and `--font`), base resets, scrollbar styles,
   `.text-gradient`, `.glitch`, `.no-scrollbar`, shimmer/marquee keyframes,
   safe-area helpers, and `prefers-reduced-motion` overrides.

2. **Tailwind theme.** The package maps tokens to utility names
   (`bg-surface`, `text-fg`, `text-primary`, etc.). Add this to your Tailwind
   config so those classes resolve (or merge in the shared
   `@xhare/config` preset when available):

   ```js
   // tailwind.config.js
   module.exports = {
     content: [
       './node_modules/@xhare/ui/src/**/*.{ts,tsx}',
       // ...your own content paths
     ],
     theme: {
       extend: {
         colors: {
           bg: 'var(--bg)',
           surface: { DEFAULT: 'var(--surface-1)', 2: 'var(--surface-2)' },
           fg: 'var(--text)',
           muted: 'var(--text-muted)',
           line: 'var(--border)',
           primary: 'var(--primary)',
           accent: 'var(--accent)',
           success: 'var(--success)',
           warning: 'var(--warning)',
           danger: 'var(--danger)',
         },
         fontFamily: { sans: ['var(--font)'] },
      borderRadius: {
           sm: 'var(--radius-sm)', md: 'var(--radius-md)',
           lg: 'var(--radius-lg)', full: 'var(--radius-full)',
         },
       },
     },
   };
   ```

3. **Light theme.** Set `<html data-theme="light">` to switch tokens to the
   light palette. Dark is the default.

## Components

| Component | Purpose |
|---|---|
| `Button` | Primary/secondary/ghost/danger button, sizes, loading, full width, icons |
| `IconButton` | Circular icon button with active scale + primary tint |
| `Avatar` | Avatar with initials fallback, LIVE ring, verified badge |
| `Badge` | Verified / Creator / Mod / Live / default pills |
| `Modal` | Portal dialog with focus trap, ESC close, overlay |
| `BottomSheet` | Bottom sheet with drag handle and backdrop |
| `Dropdown` | Menu trigger + items, outside-click / ESC close |
| `Tabs` | Underline / segmented variants with sliding indicator |
| `Toast` | `ToastProvider` + `useToast`, auto-dismissing toasts |
| `Tooltip` | Hover/focus tooltip |
| `Skeleton` | Shimmer block (text/avatar/card/video) |
| `VideoCard` | 9:16 feed card with progress, mute pill, slots |
| `VerticalPlayer` | hls.js-ready vertical player (tap, double-tap like, speed, captions, clear display) |
| `WatchPlayer` | Long-form player with full control bar + keyboard shortcuts |
| `CommentThread` | Threaded comments with pinned/creator-heart badges, replies |
| `Composer` | Comment composer with @mention / #hashtag highlighting |
| `UserRow` | Avatar + name + follow button |
| `HashtagChip` | Rounded hashtag chip |
| `SoundChip` | Spinning disc + marquee text |
| `EmptyState` | Icon + title + description + action |
| `ReportDialog` | Report reasons + notes + submit |
| `ShareSheet` | Copy link, embed, QR, social targets, Web Share API |
| `InfiniteList` | Virtualized infinite list with IntersectionObserver sentinel |
| `ConfirmDialog` | Confirmation dialog with danger variant |
| `FormField` | Label + control wrapper with error/helper (exports `controlClass`) |
| `OTPInput` | 6-digit OTP with auto-advance and paste |
| `Stepper` | Multi-step wizard header |
| `FollowButton` | Morphs between Follow / Following |
| `LikeButton` | Heart with particle burst |
| `ProgressBar` | Draggable seek bar with buffer + chapters |
| `ActionRail` | Vertical rail: avatar, like, comment, save, share |

## Usage

```tsx
import {
  Button,
  Avatar,
  ToastProvider,
  useToast,
  VerticalPlayer,
} from '@xhare/ui';

function App() {
  return (
    <ToastProvider>
      <Button variant="primary" leftIcon="plus">Upload</Button>
      <Avatar name="Sahan" verified live size="lg" />
      <VerticalPlayer src="https://example.com/video.m3u8" poster="/poster.jpg" />
    </ToastProvider>
  );
}
```

Toasts:

```tsx
const { success, error } = useToast();
success('Uploaded!');
error('Something went wrong', { title: 'Error' });
```

## Icons

Icons are Flaticon UIcons rendered through a central icon map. Import the icon
module explicitly to ensure the webfont CSS is loaded:

```tsx
import { Icon } from '@xhare/ui/icons';

<Icon name="home" size="lg" />
<Icon name="liked" solid />
```

### Icon map note

The map lives in `src/icons.ts` and maps semantic names (e.g. `home`,
`discover`, `like`, `liked`, `verified`) to UIcon classes (`fi-rr-*` regular
rounded, `fi-sr-*` solid rounded). Swapping a glyph in one place updates every
usage. Some icons use the nearest equivalent when an exact rounded glyph was
not verifiable — see the header comment in `src/icons.ts`.

### Flaticon attribution (required)

Flaticon's free license requires attribution. Add this line to a visible
credits/footer area of the application:

> Icons by Flaticon (https://www.flaticon.com/uicons)

## Design tokens

Dark is the default; light is optional. See `src/styles.css` for the full set:

```
--bg --surface-1 --surface-2 --text --text-muted --border
--primary #FE2C55 --accent #25F4EE --success #20D5A0
--warning #FFB020 --danger #FF3B30
--radius-sm 4 --radius-md 8 --radius-lg 16 --radius-full 999
--font "Proxima Nova", "Inter", system-ui, ...
```

Type scale 12/13/14/15/16/18/20/24/32, weights 400–700, 4px spacing grid.
UI motion 150–250 ms ease-out; like-burst 300 ms spring; reduced motion is
respected throughout.