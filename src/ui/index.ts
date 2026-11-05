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
export { default as SectionHeader } from './SectionHeader'
export { default as PageHeader } from './PageHeader'
export { default as SideSheet } from './SideSheet'
export { default as SplitBar } from './SplitBar'
export { default as StatLedger, DeltaChip } from './StatLedger'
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
export { ContourField } from './ContourField'
export type { ContourFieldProps } from './ContourField'
export { default as EmptyState } from './EmptyState'
export type { EmptyStateProps, EmptyVariant, EmptyStateCta } from './EmptyState'
export { Skeleton, SkeletonText, SkeletonLines, SkeletonCard, SkeletonTable, SkeletonLedger, SkeletonPage } from './Skeleton'
