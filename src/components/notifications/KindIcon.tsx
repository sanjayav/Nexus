import {
  AlertTriangle,
  AtSign,
  Bell,
  CheckCircle2,
  ClipboardList,
  Eye,
  MessageSquare,
  Undo2,
  type LucideIcon,
} from 'lucide-react'

/** The round kind icon of a notification — the inbox rows and the shell's bell. */

type Tone = 'brand' | 'info' | 'danger' | 'warning' | 'success' | 'neutral'

const KIND: Partial<Record<string, { icon: LucideIcon; tone: Tone }>> = {
  assignment: { icon: ClipboardList, tone: 'brand' },
  assigned: { icon: ClipboardList, tone: 'brand' },
  assignment_created: { icon: ClipboardList, tone: 'brand' },
  assignment_bulk_created: { icon: ClipboardList, tone: 'brand' },
  comment: { icon: MessageSquare, tone: 'neutral' },
  mention: { icon: AtSign, tone: 'info' },
  review_request: { icon: Eye, tone: 'info' },
  review_requested: { icon: Eye, tone: 'info' },
  review_decision: { icon: Eye, tone: 'info' },
  approval_requested: { icon: Eye, tone: 'info' },
  approve: { icon: CheckCircle2, tone: 'success' },
  review: { icon: Eye, tone: 'info' },
  submitted: { icon: Eye, tone: 'info' },
  rejected: { icon: Undo2, tone: 'danger' },
  returned: { icon: Undo2, tone: 'danger' },
  anomaly: { icon: AlertTriangle, tone: 'warning' },
  approved: { icon: CheckCircle2, tone: 'success' },
}

const TONE_STYLE: Record<Tone, { bg: string; fg: string }> = {
  brand: { bg: 'var(--color-brand-soft)', fg: 'var(--color-brand-strong)' },
  info: { bg: 'var(--status-info-soft)', fg: 'var(--status-info)' },
  danger: { bg: 'var(--status-danger-soft)', fg: 'var(--status-danger)' },
  warning: { bg: 'var(--status-warning-soft)', fg: 'var(--status-warning)' },
  success: { bg: 'var(--status-success-soft)', fg: 'var(--status-success)' },
  neutral: { bg: 'var(--status-neutral-soft)', fg: 'var(--status-neutral)' },
}

export default function KindIcon({ kind, size = 32 }: { kind: string; size?: number }) {
  const meta = KIND[kind] ?? { icon: Bell, tone: 'neutral' }
  const s = TONE_STYLE[meta.tone]
  const Icon = meta.icon
  return (
    <span
      aria-hidden
      className="flex items-center justify-center rounded-full flex-shrink-0"
      style={{ width: size, height: size, background: s.bg, color: s.fg }}
    >
      <Icon style={{ width: size * 0.47, height: size * 0.47 }} />
    </span>
  )
}
