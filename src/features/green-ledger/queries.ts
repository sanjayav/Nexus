import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  greenLedger,
  type CarbonCredit,
  type CarbonCreditInput,
  type GreenCertificate,
  type GreenCertificateInput,
  type GreenLedgerTotals,
} from './api'

/** One reporting year of the ledger: both record lists plus the server-computed totals. */
export interface LedgerYear {
  year: number
  certificates: GreenCertificate[]
  credits: CarbonCredit[]
  totals: GreenLedgerTotals
}

export type LedgerKind = 'eac' | 'credit'

export const greenLedgerKeys = {
  all: ['green-ledger'] as const,
  year: (year: number) => ['green-ledger', 'year', year] as const,
}

/** Records and totals for one year. Keeps the previous year on screen while the next loads. */
export function useGreenLedger(year: number) {
  return useQuery({
    queryKey: greenLedgerKeys.year(year),
    queryFn: () => greenLedger.list(year),
    placeholderData: keepPreviousData,
  })
}

/**
 * Totals depend on every row, so each write puts the server's row into the
 * cache at once and then refetches the year for fresh totals.
 */
export function useSaveCertificate(year: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: GreenCertificateInput }) =>
      id ? greenLedger.updateCertificate(id, input) : greenLedger.addCertificate(input),
    onSuccess: ({ certificate }, { id }) => {
      qc.setQueryData<LedgerYear>(
        greenLedgerKeys.year(year),
        (prev) =>
          prev && {
            ...prev,
            certificates: id
              ? prev.certificates.map((c) => (c.id === id ? certificate : c))
              : [certificate, ...prev.certificates],
          },
      )
      return qc.invalidateQueries({ queryKey: greenLedgerKeys.all })
    },
  })
}

export function useSaveCredit(year: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: CarbonCreditInput | Partial<CarbonCreditInput> }) =>
      id ? greenLedger.updateCredit(id, input) : greenLedger.addCredit(input as CarbonCreditInput),
    onSuccess: ({ credit }, { id }) => {
      qc.setQueryData<LedgerYear>(
        greenLedgerKeys.year(year),
        (prev) =>
          prev && {
            ...prev,
            credits: id ? prev.credits.map((c) => (c.id === id ? credit : c)) : [credit, ...prev.credits],
          },
      )
      return qc.invalidateQueries({ queryKey: greenLedgerKeys.all })
    },
  })
}

export function useDeleteLedgerRecord(year: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ kind, id }: { kind: LedgerKind; id: string }) =>
      kind === 'eac' ? greenLedger.removeCertificate(id) : greenLedger.removeCredit(id),
    onSuccess: (_r, { kind, id }) => {
      qc.setQueryData<LedgerYear>(
        greenLedgerKeys.year(year),
        (prev) =>
          prev && {
            ...prev,
            certificates: kind === 'eac' ? prev.certificates.filter((c) => c.id !== id) : prev.certificates,
            credits: kind === 'credit' ? prev.credits.filter((c) => c.id !== id) : prev.credits,
          },
      )
      return qc.invalidateQueries({ queryKey: greenLedgerKeys.all })
    },
  })
}
