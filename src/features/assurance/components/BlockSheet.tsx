import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, Check, X } from 'lucide-react'
import { HashValue, SideSheet, StatusPill } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import { eventTone, recordTone, shortHash, type LedgerRow } from '../model'
import { useLedgerLabels } from './ledgerLabels'

/**
 * One block in full: what it records, its three hashes, and the links to the
 * previous and next block (does each stored link match its neighbour?).
 */
export default function BlockSheet({
  row,
  previous,
  next,
  onClose,
  onOpen,
}: {
  row: LedgerRow | null
  previous: LedgerRow | null
  next: LedgerRow | null
  onClose: () => void
  onOpen: (row: LedgerRow) => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const label = useLedgerLabels()
  const metadata = row ? Object.entries(row.metadata).filter(([, v]) => v !== null && v !== '') : []

  return (
    <SideSheet
      open={row !== null}
      onClose={onClose}
      width={560}
      title={row ? t('blockchain.block.title', { block: row.block }) : ''}
      description={row ? label.record(row.recordType) : undefined}
    >
      {row && (
        <div className="space-y-8">
          <dl className="grid grid-cols-[minmax(0,140px)_1fr] gap-x-4 gap-y-3 text-small">
            <Item term={t('blockchain.block.event')}>
              <StatusPill tone={eventTone(row.kind)} dot size="sm">
                {label.event(row.kind)}
              </StatusPill>
            </Item>
            <Item term={t('blockchain.block.status')}>
              <StatusPill tone={recordTone(row.status)} size="sm">
                {label.status(row.status)}
              </StatusPill>
            </Item>
            <Item term={t('blockchain.block.time')}>{f.dateTime(row.at, { seconds: true })}</Item>
            {row.facility && <Item term={t('blockchain.block.facility')}>{row.facility}</Item>}
            {row.dataPoint && <Item term={t('blockchain.block.record')}>{row.dataPoint}</Item>}
            <Item term={t('blockchain.block.actor')}>{row.actor ?? t('blockchain.system')}</Item>
            {row.approver && <Item term={t('blockchain.block.approver')}>{row.approver}</Item>}
            {row.referenceId && (
              <Item term={t('blockchain.block.reference')}>
                <code className="break-all font-mono text-caption">{row.referenceId}</code>
              </Item>
            )}
            {row.verifierDid && (
              <Item term={t('blockchain.block.verifier')}>
                <code className="break-all font-mono text-caption">{row.verifierDid}</code>
              </Item>
            )}
          </dl>

          <section aria-labelledby="block-hashes" className="space-y-3">
            <h3 id="block-hashes" className="type-h3 text-[var(--text-primary)]">
              {t('blockchain.block.hashes')}
            </h3>
            <HashRow label={t('blockchain.block.dataHash')} value={row.dataHash} />
            {row.previousHash && <HashRow label={t('blockchain.block.previousHash')} value={row.previousHash} />}
            <HashRow label={t('blockchain.block.txHash')} value={row.txHash} />
          </section>

          <section aria-labelledby="block-links" className="space-y-3">
            <div>
              <h3 id="block-links" className="type-h3 text-[var(--text-primary)]">
                {t('blockchain.block.links')}
              </h3>
              <p className="mt-1 text-small text-[var(--text-secondary)]">{t('blockchain.block.linksBody')}</p>
            </div>
            <ol className="space-y-1">
              <Neighbour
                caption={t('blockchain.block.previous')}
                row={previous}
                empty={t('blockchain.block.genesis')}
                linked={previous ? row.previousHash === previous.dataHash : null}
                onOpen={onOpen}
              />
              <li aria-hidden className="flex justify-center text-[var(--text-quaternary)]">
                <ArrowDown className="h-3.5 w-3.5" />
              </li>
              <li className="rounded-[var(--radius-md)] border border-[var(--border-focus)] bg-[var(--color-brand-soft)] px-3 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-small font-medium text-[var(--text-primary)]">#{row.block}</span>
                  <span className="font-mono text-caption text-[var(--text-secondary)]">{shortHash(row.dataHash)}</span>
                </div>
              </li>
              <li aria-hidden className="flex justify-center text-[var(--text-quaternary)]">
                <ArrowDown className="h-3.5 w-3.5" />
              </li>
              <Neighbour
                caption={t('blockchain.block.next')}
                row={next}
                empty={t('blockchain.block.tip')}
                linked={next ? next.previousHash === row.dataHash : null}
                onOpen={onOpen}
              />
            </ol>
          </section>

          {metadata.length > 0 && (
            <section aria-labelledby="block-meta" className="space-y-3">
              <h3 id="block-meta" className="type-h3 text-[var(--text-primary)]">
                {t('blockchain.block.metadata')}
              </h3>
              <dl className="grid grid-cols-[minmax(0,140px)_1fr] gap-x-4 gap-y-2 text-small">
                {metadata.map(([k, v]) => (
                  <Item key={k} term={<code className="font-mono text-caption">{k}</code>}>
                    <span className="break-words">{typeof v === 'string' ? v : JSON.stringify(v)}</span>
                  </Item>
                ))}
              </dl>
            </section>
          )}
        </div>
      )}
    </SideSheet>
  )
}

function Item({ term, children }: { term: ReactNode; children: ReactNode }) {
  return (
    <>
      <dt className="text-[var(--text-tertiary)]">{term}</dt>
      <dd className="min-w-0 text-[var(--text-primary)]">{children}</dd>
    </>
  )
}

function HashRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="mb-1 text-caption text-[var(--text-tertiary)]">{label}</div>
      <HashValue value={value} name={label} tone="subtle" />
    </div>
  )
}

function Neighbour({
  caption,
  row,
  empty,
  linked,
  onOpen,
}: {
  caption: string
  row: LedgerRow | null
  empty: string
  linked: boolean | null
  onOpen: (row: LedgerRow) => void
}) {
  const { t } = useTranslation()
  if (!row) {
    return (
      <li className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] px-3 py-2.5 text-caption text-[var(--text-tertiary)]">
        {empty}
      </li>
    )
  }
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(row)}
        className="w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-3 py-2.5 text-left transition-colors duration-micro hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-caption text-[var(--text-tertiary)]">{caption}</span>
          {linked === true && (
            <span className="inline-flex items-center gap-1 text-caption font-medium text-[var(--status-success)]">
              <Check className="h-3 w-3" aria-hidden />
              {t('blockchain.block.linkOk')}
            </span>
          )}
          {linked === false && (
            <span className="inline-flex items-center gap-1 text-caption font-medium text-[var(--status-danger)]">
              <X className="h-3 w-3" aria-hidden />
              {t('blockchain.block.linkBroken')}
            </span>
          )}
        </div>
        <div className="mt-0.5 flex items-center justify-between gap-3">
          <span className="font-mono text-small text-[var(--text-primary)]">#{row.block}</span>
          <span className="font-mono text-caption text-[var(--text-secondary)]">{shortHash(row.dataHash)}</span>
        </div>
      </button>
    </li>
  )
}
