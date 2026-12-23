/**
 * The organisation itself (api/org): entity tree, members, the frameworks the
 * tenant has enabled, reporting periods, plus pure tree helpers that work on
 * an already-loaded entity list. Wire rows are snake_case; the mapped
 * client shapes are camelCase.
 */
import { ApiError, request } from '../http/client'
import type { PlatformRole } from '../rbac'

export type EntityType = 'group' | 'business_unit' | 'subsidiary' | 'plant' | 'office'

export interface OrgEntity {
  id: string
  parentId: string | null
  type: EntityType
  name: string
  code?: string
  country?: string
  equity?: number
  industry?: string
  /** 纳入合并范围日期 — data counts from this date (YYYY-MM-DD). */
  includedFrom?: string
  createdAt: string
}

export interface OrgMember {
  id: string
  userId: string | null
  name: string
  email: string
  role: PlatformRole
  entityId: string
  createdAt: string
}

export interface ReportingPeriod {
  id: string
  framework_id: string
  year: number
  label: string
  status: 'setup' | 'active' | 'locked' | 'published' | 'archived'
  start_date: string | null
  end_date: string | null
  submission_deadline: string | null
  /** 数据截止日 — internal data cut-off; new assignments default their due date to it. */
  data_cutoff?: string | null
  locked_at: string | null
  locked_by: string | null
  published_at: string | null
  published_by: string | null
  publish_hash: string | null
  notes: string | null
  created_at: string
}

// ── Wire shapes (snake_case from API) → local (camelCase) ──────────

interface EntityWire {
  id: string
  parent_id: string | null
  type: EntityType
  name: string
  code: string | null
  country: string | null
  equity: number | null
  industry: string | null
  included_from?: string | null
  created_at: string
}
function mapEntity(e: EntityWire): OrgEntity {
  return {
    id: e.id,
    parentId: e.parent_id,
    type: e.type,
    name: e.name,
    code: e.code ?? undefined,
    country: e.country ?? undefined,
    equity: e.equity != null ? Number(e.equity) : undefined,
    industry: e.industry ?? undefined,
    includedFrom: e.included_from ?? undefined,
    createdAt: e.created_at,
  }
}

interface MemberWire {
  id: string
  user_id: string | null
  entity_id: string
  email: string
  name: string
  role: PlatformRole
  created_at: string
}
function mapMember(m: MemberWire): OrgMember {
  return {
    id: m.id,
    userId: m.user_id,
    entityId: m.entity_id,
    email: m.email,
    name: m.name,
    role: m.role,
    createdAt: m.created_at,
  }
}

/** The tenant's display identity (GET /api/org?view=tenant-brand). */
export interface OrgBrand {
  /** Canonical name; `useOrgBrand()` already swaps in `name_zh` for a Chinese UI. */
  name: string
  name_zh?: string | null
  legal_name: string | null
  legal_name_zh?: string | null
  thai_name: string | null
  country: string | null
  primary_color: string | null
  secondary_color: string | null
  logo_mark: string | null
  industry: string | null
  headquarters: string | null
  website: string | null
}

/** The organisation's open reporting year — the `reporting_year_id` every data_value write carries. */
export interface ActiveReportingYear {
  id: string
  year: number
  status: string
}

export const orgApi = {
  tenantBrand: () => request<OrgBrand>('/org?view=tenant-brand'),
  /** The open reporting year, or null when the organisation has none yet (404). Read-only: never creates one. */
  async activeReportingYear(): Promise<ActiveReportingYear | null> {
    try {
      const y = await request<{ id: string; year: number | string; status?: string | null }>('/reporting-year/active')
      return { id: y.id, year: Number(y.year), status: String(y.status ?? '') }
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null
      throw e
    }
  },
  // Entities
  async listEntities(): Promise<OrgEntity[]> {
    const wire = await request<EntityWire[]>('/org?view=entities')
    return wire.map(mapEntity)
  },
  async addEntity(data: Omit<OrgEntity, 'id' | 'createdAt'>): Promise<OrgEntity> {
    const wire = await request<EntityWire>('/org', {
      method: 'POST',
      json: {
        action: 'add-entity',
        parent_id: data.parentId,
        type: data.type,
        name: data.name,
        code: data.code,
        country: data.country,
        equity: data.equity,
        industry: data.industry,
        included_from: data.includedFrom,
      },
    })
    return mapEntity(wire)
  },
  async updateEntity(id: string, patch: Partial<Omit<OrgEntity, 'id' | 'createdAt'>>): Promise<void> {
    await request('/org', {
      method: 'POST',
      json: {
        action: 'update-entity',
        id,
        name: patch.name,
        code: patch.code,
        country: patch.country,
        equity: patch.equity,
        industry: patch.industry,
        parent_id: patch.parentId,
        included_from: patch.includedFrom,
      },
    })
  },
  async removeEntity(id: string): Promise<void> {
    await request('/org', { method: 'POST', json: { action: 'remove-entity', id } })
  },

  async listMembers(): Promise<OrgMember[]> {
    const wire = await request<MemberWire[]>('/org?view=members')
    return wire.map(mapMember)
  },
  /**
   * Make a person answer for a unit. `role` is their role in this
   * organisation; the server applies the same grant rules as /api/users.
   */
  async addMember(m: {
    entityId: string
    userId: string
    email: string
    name: string
    role: string
  }): Promise<{ id: string }> {
    return request<{ id: string }>('/org', {
      method: 'POST',
      json: {
        action: 'add-member',
        entity_id: m.entityId,
        user_id: m.userId,
        email: m.email,
        name: m.name,
        role: m.role,
      },
    })
  },
  /** Remove one unit membership (by membership id). */
  async removeMember(id: string): Promise<void> {
    await request('/org', { method: 'POST', json: { action: 'remove-member', id } })
  },

  // Framework enablement (per tenant)
  async listEnabledFrameworks(): Promise<string[]> {
    const wire = await request<Array<{ framework_id: string }>>('/org?view=enabled-frameworks')
    return wire.map((w) => w.framework_id)
  },
  async enableFramework(framework_id: string): Promise<void> {
    await request('/org', { method: 'POST', json: { action: 'enable-framework', framework_id } })
  },
  async disableFramework(framework_id: string): Promise<void> {
    await request('/org', { method: 'POST', json: { action: 'disable-framework', framework_id } })
  },
  async setPreferredFramework(framework_id: string): Promise<void> {
    await request('/org', { method: 'POST', json: { action: 'set-preferred-framework', framework_id } })
  },

  // ── Reporting periods ─────────────────────────────────
  async listPeriods(): Promise<ReportingPeriod[]> {
    return request<ReportingPeriod[]>('/org?view=periods')
  },
  async createPeriod(data: Partial<ReportingPeriod> & { year: number; label: string }): Promise<{ id: string }> {
    return request('/org', { method: 'POST', json: { action: 'create-period', ...data } })
  },
  async transitionPeriod(id: string, status: ReportingPeriod['status']): Promise<void> {
    await request('/org', { method: 'POST', json: { action: 'transition-period', id, status } })
  },

  // Utility — tree helpers that operate on a pre-loaded entity set
  descendantIds(entities: OrgEntity[], entityId: string): string[] {
    const out = new Set<string>([entityId])
    let changed = true
    while (changed) {
      changed = false
      for (const e of entities) {
        if (e.parentId && out.has(e.parentId) && !out.has(e.id)) {
          out.add(e.id)
          changed = true
        }
      }
    }
    return Array.from(out)
  },
  pathOf(entities: OrgEntity[], entityId: string): OrgEntity[] {
    const byId = new Map(entities.map((e) => [e.id, e]))
    const out: OrgEntity[] = []
    let cur = byId.get(entityId)
    while (cur) {
      out.unshift(cur)
      cur = cur.parentId ? byId.get(cur.parentId) : undefined
    }
    return out
  },
  membersForEntity(entities: OrgEntity[], members: OrgMember[], entityId: string): OrgMember[] {
    const ids = new Set(orgApi.descendantIds(entities, entityId))
    return members.filter((m) => ids.has(m.entityId))
  },
}
