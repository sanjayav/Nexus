import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { formatCitedValue, pendingPlaceholder } from '../../../../shared/reports/format'
import type { ContentDto } from '../api'
import { chapterRepeatsTitle, groupByChapter, sectionAnchor } from '../present'

/**
 * The report as long-form reading: chapter headings, numbered sections and
 * paragraphs in the serif at the reading measure (16/26, 17/30 under zh). Cited figures render in medium weight with
 * their source as a tooltip; an uncited placeholder stays visibly pending.
 */
export default function ReaderDocument({ content }: { content: ContentDto }) {
  const { t } = useTranslation()
  const lang = content.report.language
  const cites = useMemo(() => new Map(content.citations.map((c) => [c.id, c])), [content])

  return (
    <div className="space-y-14" lang={lang === 'zh' ? 'zh-CN' : 'en'}>
      {groupByChapter(content.sections).map((c) => {
        const solo = chapterRepeatsTitle(
          c.chapter,
          c.sections.map((s) => s.title),
        )
        return (
          <section key={c.chapter} className="space-y-10">
            <h2 className="type-h1 border-b border-[var(--border-subtle)] pb-3 text-[var(--text-primary)] text-balance">
              {c.chapter}
            </h2>
            {c.sections.map((s) => (
              <section key={s.id} id={sectionAnchor(s.id)} className="scroll-mt-24">
                {!solo && (
                  <h3 className="type-h2 mb-4 text-[var(--text-primary)]">
                    <span className="mr-2 tabular-nums text-[var(--text-tertiary)]">{s.number}</span>
                    {s.title}
                  </h3>
                )}
                {s.body.blocks.length === 0 && (
                  <p className="text-small text-[var(--text-tertiary)]">{t('reports.reader.emptySection')}</p>
                )}
                {s.body.blocks.map((b) => {
                  const Tag = b.type === 'h' ? 'h4' : 'p'
                  return (
                    <Tag
                      key={b.id}
                      className={
                        b.type === 'h'
                          ? 'type-h3 mb-2 mt-6 text-[var(--text-primary)]'
                          : 'mb-5 font-serif text-lead text-[var(--text-primary)]'
                      }
                    >
                      {b.runs.map((r, i) => {
                        if (r.t === 'text') return <span key={i}>{r.text}</span>
                        const c = cites.get(r.id)
                        if (c?.value != null) {
                          return (
                            <span
                              key={i}
                              className="font-medium tabular-nums underline decoration-[var(--color-brand-line)] decoration-1 underline-offset-4"
                              title={`${c.label}${c.approvedBy.name ? ` · ${c.approvedBy.name}` : ''}`}
                            >
                              {formatCitedValue(c.value, c.unit, lang)}
                            </span>
                          )
                        }
                        return (
                          <span
                            key={i}
                            className="rounded-[var(--radius-xs)] bg-[var(--status-warning-soft)] px-1 text-[var(--status-warning)]"
                          >
                            {pendingPlaceholder(c?.label ?? '?', lang)}
                          </span>
                        )
                      })}
                    </Tag>
                  )
                })}
              </section>
            ))}
          </section>
        )
      })}
    </div>
  )
}
