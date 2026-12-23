/**
 * Nexus design system — the one primitive library. Page code imports from here:
 *
 *   import { Button, Card, StatLedger, StatusPill, StateBoundary, notify } from '../../ui'
 *
 * Primitives never fetch data or import from `features/`. Not re-exported
 * (import by path): `ChartFrame` (pulls in Recharts), `Toaster` (mounted once
 * by the app), `motion` tokens, `theme`, `tableMotion`.
 */
export { default as Button } from './Button'
export { default as Card } from './Card'
export { default as Badge } from './Badge'
export { default as Input } from './Input'
export { default as Select } from './Select'
export { default as Tabs } from './Tabs'
export { default as TabNav } from './TabNav'
export type { TabNavItem, TabNavProps } from './TabNav'
export { default as AiMark, AiMarkInline } from './AiMark'
export type { AiMarkProps } from './AiMark'
export { default as SectionHeader } from './SectionHeader'
export { default as PageHeader } from './PageHeader'
export { default as SideSheet } from './SideSheet'
export { default as SplitBar } from './SplitBar'
export { default as StatLedger, DeltaChip, Figure } from './StatLedger'
export type { StatLedgerItem, StatLedgerProps, LedgerDelta, LedgerTone } from './StatLedger'
export { default as StatusPill, toneForStatus } from './StatusPill'
export type { StatusPillProps, PillStatus, PillTone } from './StatusPill'
export { default as StateBoundary } from './StateBoundary'
export type { StateBoundaryProps } from './StateBoundary'
export { default as NumberTicker } from './NumberTicker'
export type { NumberTickerProps, TickerFormat } from './NumberTicker'
export { default as Sparkline } from './Sparkline'
export type { SparklineProps } from './Sparkline'
export { default as SealCheck } from './SealCheck'
export type { SealCheckProps } from './SealCheck'
export { default as ConfirmSheet, useConfirm, confirmAction } from './ConfirmSheet'
export type { ConfirmSheetProps, ConfirmOptions } from './ConfirmSheet'
export { notify } from './toast'
export type { NotifyOptions } from './toast'
export { default as Illustration, ILLUSTRATION_NAMES } from './Illustration'
export type { IllustrationName, IllustrationProps } from './Illustration'
export { default as EmptyState } from './EmptyState'
export type { EmptyStateProps, EmptyVariant, EmptyStateCta } from './EmptyState'
export {
  Skeleton,
  SkeletonText,
  SkeletonLines,
  SkeletonCard,
  SkeletonTable,
  SkeletonLedger,
  SkeletonPage,
} from './Skeleton'

// ── Layout & content ────────────────────────────────────────────────────────
export { CardHeader, CardBody, CardFooter } from './Card'
export type { CardHeaderProps } from './Card'
export { default as Section } from './Section'
export type { SectionProps } from './Section'
export { default as StatTile } from './StatTile'
export type { StatTileProps } from './StatTile'
export { TableFrame, TableToolbar, Table, Th, Tr, Td } from './DataTable'

// ── Forms ───────────────────────────────────────────────────────────────────
export { Field, Textarea, controlClass } from './Field'
export type { FieldProps } from './Field'
export { default as SegmentedControl } from './SegmentedControl'
export type { SegmentOption, SegmentedControlProps } from './SegmentedControl'

// ── Overlays & feedback ─────────────────────────────────────────────────────
export { default as Dialog } from './Dialog'
export type { DialogProps } from './Dialog'
export { default as Tooltip } from './Tooltip'
export type { TooltipProps } from './Tooltip'
export { default as Menu } from './Menu'
export type { MenuItem, MenuEntry, MenuProps } from './Menu'
export { default as Banner } from './Banner'
export type { BannerProps, BannerTone } from './Banner'
export { Progress, Meter } from './Progress'
export type { ProgressProps, MeterProps } from './Progress'

// ── Identity ────────────────────────────────────────────────────────────────
export { default as Avatar, initialsOf } from './Avatar'
export type { AvatarProps } from './Avatar'
export { default as Kbd } from './Kbd'
export { default as BrandLockup, NexusWordmark, BRAND_ASSETS } from './BrandLockup'
export { NexusLogo, NexusMark } from './NexusLogo'
export type { NexusLogoProps, NexusMarkProps } from './NexusLogo'
export { AnimatedArrow, AnimatedCheck, LoadingMark } from './AnimatedIcons'
export type { AnimatedArrowProps, AnimatedCheckProps } from './AnimatedIcons'
export { default as Switch } from './Switch'
export type { SwitchProps } from './Switch'
export type { BrandLockupProps, BrandLockupSize, BrandSurface } from './BrandLockup'
export { default as ThemeToggle } from './ThemeToggle'

// ── Actions & selection ─────────────────────────────────────────────────────
export { default as IconButton } from './IconButton'
export type { IconButtonProps } from './IconButton'
export { default as RowActions } from './RowActions'
export type { RowActionsProps } from './RowActions'
export { default as Check } from './Check'
export type { CheckProps } from './Check'

// ── Tables & lists ──────────────────────────────────────────────────────────
export { default as SearchField } from './SearchField'
export type { SearchFieldProps } from './SearchField'
export { default as MultiSelectFilter } from './MultiSelectFilter'
export type { MultiSelectFilterProps, MultiSelectOption } from './MultiSelectFilter'
export { moveRowFocus } from './rowFocus'
export { default as DetailList } from './DetailList'
export type { DetailListProps, DetailItem } from './DetailList'
export { default as HashValue } from './HashValue'
export type { HashValueProps } from './HashValue'
export { default as AvatarStack } from './AvatarStack'
export type { AvatarStackProps, StackPerson } from './AvatarStack'
export { default as IconTile } from './IconTile'
export type { IconTileProps } from './IconTile'

// ── Data figures ────────────────────────────────────────────────────────────
export { default as ProgressRing } from './ProgressRing'
export type { ProgressRingProps } from './ProgressRing'
export { default as DeltaBar } from './DeltaBar'
export type { DeltaBarProps } from './DeltaBar'
export { default as MeterList } from './MeterList'
export type { MeterListProps, MeterRow } from './MeterList'

// ── Navigation, upload & verification ───────────────────────────────────────
export { default as ButtonLink } from './ButtonLink'
export type { ButtonLinkProps } from './ButtonLink'
export { buttonClass } from './buttonStyles'
export type { ButtonVariant, ButtonSize } from './buttonStyles'
export { default as FileDropZone } from './FileDropZone'
export type { FileDropZoneProps } from './FileDropZone'
export { default as CodeInput } from './CodeInput'
export type { CodeInputProps } from './CodeInput'
export { useCountdown, clock } from './useCountdown'

// ── Flows & selection bars ──────────────────────────────────────────────────
export { default as LifecycleStepper } from './LifecycleStepper'
export type { LifecycleStepperProps, LifecycleStep } from './LifecycleStepper'
export { default as BulkActionBar, BulkAction } from './BulkActionBar'
export type { BulkActionBarProps } from './BulkActionBar'
export { default as ChoiceCard } from './ChoiceCard'
export type { ChoiceCardProps } from './ChoiceCard'
export { RailStep, StepProgress } from './StepRail'
