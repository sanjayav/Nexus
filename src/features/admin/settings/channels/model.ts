import type { ImChannelId } from '../../api'

export const CHANNELS: ImChannelId[] = ['dingtalk', 'feishu', 'wecom']

/** Webhook hosts each platform issues; anything else is refused before it reaches the server. */
export const HOSTS: Record<ImChannelId, string[]> = {
  dingtalk: ['oapi.dingtalk.com'],
  feishu: ['open.feishu.cn', 'open.larksuite.com'],
  wecom: ['qyapi.weixin.qq.com'],
}

/** Notification kinds grouped the way admins think about them (server kind strings in api/org.ts, api/workflow). */
export const KIND_GROUPS: { id: string; kinds: string[] }[] = [
  { id: 'assignments', kinds: ['assignment_created', 'assignment_bulk_created'] },
  { id: 'reviews', kinds: ['review_requested', 'review_request'] },
  { id: 'approvals', kinds: ['approval_requested'] },
  { id: 'decisions', kinds: ['approved', 'rejected'] },
  { id: 'discussion', kinds: ['comment', 'mention'] },
]

/** Brand initial tiles: monochrome ink, not vendor colours (no logos shipped). */
export const MARK: Record<ImChannelId, string> = { dingtalk: '钉', feishu: '飞', wecom: '企' }

/** WeCom group robots have no signing secret. */
export const supportsSecret = (channel: ImChannelId) => channel !== 'wecom'

export function hostOk(channel: ImChannelId, url: string): boolean {
  try {
    const u = new URL(url.trim())
    return u.protocol === 'https:' && HOSTS[channel].includes(u.hostname)
  } catch {
    return false
  }
}

/** Group ids whose kinds appear in a stored kinds list. */
export function groupsOf(kinds: string[]): string[] {
  return KIND_GROUPS.filter((g) => g.kinds.some((k) => kinds.includes(k))).map((g) => g.id)
}

/** Expand selected group ids back to server kind strings (null = every kind). */
export function kindsOf(allKinds: boolean, groups: string[]): string[] | null {
  return allKinds ? null : KIND_GROUPS.filter((g) => groups.includes(g.id)).flatMap((g) => g.kinds)
}
