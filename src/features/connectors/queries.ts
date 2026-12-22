import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { heavyQuery } from '../../lib/queries/client'
import { connectors, type ConnectorImportResult, type ConnectorProvider } from './api'

export const connectorKeys = {
  all: ['connectors'] as const,
  catalogue: () => ['connectors', 'catalogue'] as const,
  templates: () => ['connectors', 'templates'] as const,
  imports: () => ['connectors', 'imports'] as const,
  detail: (id: string) => ['connectors', 'detail', id] as const,
}

/** Live adapters (incl. coming-soon catalogue entries) and the org's connections. */
export function useConnectorCatalogue() {
  return useQuery({ queryKey: connectorKeys.catalogue(), queryFn: () => connectors.list() })
}

/** CSV mapping templates; they change only with a release, so they stay fresh for the session. */
export function useConnectorTemplates() {
  return useQuery({
    queryKey: connectorKeys.templates(),
    queryFn: () => connectors.templates(),
    ...heavyQuery,
    staleTime: Infinity,
  })
}

export function useConnectorImports() {
  return useQuery({ queryKey: connectorKeys.imports(), queryFn: () => connectors.imports() })
}

/** One connection plus its last 20 sync runs. */
export function useConnection(id: string | undefined) {
  return useQuery({
    queryKey: connectorKeys.detail(id ?? ''),
    queryFn: () => connectors.get(id ?? ''),
    enabled: !!id,
  })
}

/** Starts the provider's OAuth flow; the caller redirects to the returned URL. */
export function useStartOAuth() {
  return useMutation({ mutationFn: (provider: ConnectorProvider) => connectors.startOAuth(provider) })
}

export interface ImportVars {
  templateId: string
  fileName: string
  rows: Record<string, string>[]
  signal?: AbortSignal
}

export function useImportCsv() {
  const qc = useQueryClient()
  return useMutation<ConnectorImportResult, unknown, ImportVars>({
    mutationFn: ({ signal, ...data }) => connectors.import(data, { signal }),
    onSettled: () => qc.invalidateQueries({ queryKey: connectorKeys.imports() }),
  })
}

export function useSyncConnection(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (range: { fromDate?: string; toDate?: string }) => connectors.sync(id, range),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: connectorKeys.detail(id) }),
        qc.invalidateQueries({ queryKey: connectorKeys.catalogue() }),
      ]),
  })
}

export function useDisconnect(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => connectors.disconnect(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: connectorKeys.all }),
  })
}
