import {
  Briefcase,
  Cloud,
  Cpu,
  Database,
  FileText,
  FileUp,
  Layers,
  Server,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import type { PillTone } from '../../ui'
import type { ConnectorAdapterInfo, ConnectorConnectionRow, ConnectorProvider } from './api'

/** CSV mapping-template sources. `name` is a product name (never translated) unless `nameKey` is set. */
export type SourceKey = 'sap_s4hana' | 'netsuite' | 'snowflake' | 'generic_csv'

export const CSV_SOURCES: ReadonlyArray<{ key: SourceKey; name: string; nameKey?: string; icon: LucideIcon }> = [
  { key: 'sap_s4hana', name: 'SAP S/4HANA', icon: Database },
  { key: 'netsuite', name: 'NetSuite', icon: Layers },
  { key: 'snowflake', name: 'Snowflake', icon: Cloud },
  { key: 'generic_csv', name: 'Generic CSV', nameKey: 'connectorsPage.sources.generic_csv.name', icon: FileUp },
]

const PROVIDER_ICONS: Partial<Record<ConnectorProvider, LucideIcon>> = {
  sap_s4hana: Database,
  oracle_fusion: Database,
  netsuite: Layers,
  workday: Briefcase,
  salesforce: Cloud,
  snowflake: Cloud,
  aws: Server,
  gcp: Server,
  azure: Server,
  generic_rest: Zap,
}

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  ERP: Database,
  HCM: Users,
  IoT: Cpu,
  Utilities: Zap,
  Metering: Zap,
  Energy: Zap,
  Regulatory: FileText,
  Cloud: Server,
  'Data Warehouse': Cloud,
}

export function iconForProvider(provider: string, category?: string): LucideIcon {
  return PROVIDER_ICONS[provider as ConnectorProvider] ?? (category ? CATEGORY_ICONS[category] : undefined) ?? Database
}

/** Display name / description in the UI language (the registry carries zh copy for mainland systems). */
export function adapterName(a: ConnectorAdapterInfo, zh: boolean): string {
  return (zh && a.nameZh) || a.name
}
export function adapterDescription(a: ConnectorAdapterInfo, zh: boolean): string {
  return (zh && a.descriptionZh) || a.description
}

export type AdapterState = 'connected' | 'error' | 'disconnected' | 'pending' | 'available'

/**
 * Adapters this deployment can connect from the app: OAuth with the client
 * id/secret set on the server. Others never get a card (no dead "Connect").
 */
export function isConnectable(a: ConnectorAdapterInfo): boolean {
  return a.authType === 'oauth2' && a.serverConfigured
}

/** What a catalogue card can offer, given the org's connection for that provider (if any). */
export function adapterState(conn: ConnectorConnectionRow | undefined): AdapterState {
  if (conn) {
    if (conn.status === 'active') return 'connected'
    if (conn.status === 'error') return 'error'
    if (conn.status === 'disabled') return 'disconnected'
    return 'pending'
  }
  return 'available'
}

export const CONNECTION_TONE: Record<ConnectorConnectionRow['status'], { tone: PillTone; dot?: boolean }> = {
  active: { tone: 'success', dot: true },
  error: { tone: 'danger' },
  pending: { tone: 'info', dot: true },
  disabled: { tone: 'neutral' },
}

export const RUN_TONE: Partial<Record<string, { tone: PillTone; dot?: boolean }>> = {
  complete: { tone: 'success' },
  failed: { tone: 'danger' },
  running: { tone: 'info', dot: true },
  cancelled: { tone: 'neutral' },
}

export const IMPORT_TONE: Partial<Record<string, { tone: PillTone; dot?: boolean }>> = {
  complete: { tone: 'success' },
  failed: { tone: 'danger' },
  processing: { tone: 'info', dot: true },
  pending: { tone: 'neutral', dot: true },
}
