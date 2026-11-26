/**
 * @xhare/ui — Xhare design system and UI kit.
 *
 * Import components from the package root, icons from `@xhare/ui/icons`, and
 * the global design tokens from `@xhare/ui/styles.css`.
 */

// Core utilities & hooks
export { cn } from './cn';
export {
  useOnClickOutside,
  useEscapeKey,
  useFocusTrap,
  usePrefersReducedMotion,
  useVisibilityPlayback,
  useBodyScrollLock,
  resetAllBodyScrollLocks,
} from './hooks';
export type {
  UseVisibilityPlaybackOptions,
  UseVisibilityPlaybackResult,
} from './hooks';

// Icon system
export { Icon, iconMap } from './icons';
export type { IconName, IconSize, IconProps } from './icons';

// Components
export { Button } from './components/Button';
export type { ButtonProps, ButtonVariant, ButtonSize } from './components/Button';
export { IconButton } from './components/IconButton';
export type { IconButtonProps, IconButtonSize, IconButtonVariant } from './components/IconButton';
export { Avatar } from './components/Avatar';
export type { AvatarProps, AvatarSize } from './components/Avatar';
export { Badge } from './components/Badge';
export type { BadgeProps, BadgeVariant } from './components/Badge';
export { Modal } from './components/Modal';
export type { ModalProps, ModalSize } from './components/Modal';
export { BottomSheet } from './components/BottomSheet';
export type { BottomSheetProps } from './components/BottomSheet';
export { Dropdown } from './components/Dropdown';
export type { DropdownProps, DropdownItem } from './components/Dropdown';
export { Select } from './components/Select';
export type { SelectProps, SelectOption } from './components/Select';
export { Tabs } from './components/Tabs';
export type { TabsProps, TabItem } from './components/Tabs';
export { ToastProvider, useToast } from './components/Toast';
export type { ToastProviderProps, ToastOptions, ToastVariant, ToastPosition } from './components/Toast';
export { Tooltip } from './components/Tooltip';
export type { TooltipProps, TooltipPosition } from './components/Tooltip';
export { Skeleton } from './components/Skeleton';
export type { SkeletonProps, SkeletonVariant } from './components/Skeleton';
export { VideoCard } from './components/VideoCard';
export type { VideoCardProps } from './components/VideoCard';
export { VerticalPlayer } from './components/VerticalPlayer';
export type {
  VerticalPlayerProps,
  VerticalPlayerCaptions,
  VerticalPlayerChapter,
  VerticalPlayerQuality,
  SharedSubtitleTrack,
  HlsLike,
  HlsConstructor,
} from './components/VerticalPlayer';
export { CommentThread } from './components/CommentThread';
export type { CommentThreadProps, CommentData, CommentAuthor } from './components/CommentThread';
export { Composer } from './components/Composer';
export type { ComposerProps, MentionSuggestion } from './components/Composer';
export { UserRow } from './components/UserRow';
export type { UserRowProps } from './components/UserRow';
export { HashtagChip } from './components/HashtagChip';
export type { HashtagChipProps } from './components/HashtagChip';
export { SoundChip } from './components/SoundChip';
export type { SoundChipProps } from './components/SoundChip';
export { EmptyState } from './components/EmptyState';
export type { EmptyStateProps } from './components/EmptyState';
export { ReportDialog } from './components/ReportDialog';
export type { ReportDialogProps, ReportReason } from './components/ReportDialog';
export { ShareSheet } from './components/ShareSheet';
export type { ShareSheetProps, ShareRecipient } from './components/ShareSheet';
export { InfiniteList } from './components/InfiniteList';
export type { InfiniteListProps } from './components/InfiniteList';
export { ConfirmDialog } from './components/ConfirmDialog';
export type { ConfirmDialogProps } from './components/ConfirmDialog';
export { FormField, controlClass } from './components/FormField';
export type { FormFieldProps } from './components/FormField';
export { PasswordInput } from './components/PasswordInput';
export type { PasswordInputProps } from './components/PasswordInput';
export { OTPInput } from './components/OTPInput';
export type { OTPInputProps } from './components/OTPInput';
export { Stepper } from './components/Stepper';
export type { StepperProps, StepperStep } from './components/Stepper';
export { FollowButton } from './components/FollowButton';
export type { FollowButtonProps } from './components/FollowButton';
export { LikeButton } from './components/LikeButton';
export type { LikeButtonProps } from './components/LikeButton';
export { ProgressBar } from './components/ProgressBar';
export type { ProgressBarProps, ProgressBarChapter } from './components/ProgressBar';

// Subtitle utilities (.srt / .vtt local loader)
export { parseSubtitleText, findActiveSubtitleCue } from './utils/subtitles';
export type { SubtitleCue } from './utils/subtitles';
export { ActionRail } from './components/ActionRail';
export type { ActionRailProps } from './components/ActionRail';
export { adaptiveHlsConfig, attachAdaptiveHls, attachNativeAdaptive } from './utils/adaptive-playback';
