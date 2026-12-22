import { useTranslation } from 'react-i18next'
import type { ContentDto } from '../api'
import { sectionAnchor } from '../present'

/** A quiet contents list beside the text; jumps without changing the route. */
export default function ReaderToc({ content }: { content: ContentDto }) {
  const { t } = useTranslation()
  const jump = (id: string) => {
    document.getElementById(sectionAnchor(id))?.scrollIntoView({ block: 'start' })
  }
  return (
    <nav
      aria-label={t('reports.reader.contents')}
      className="sticky top-4 max-h-[calc(100vh-var(--topbar-h)-2rem)] overflow-y-auto"
    >
      <div className="mb-3 text-caption text-[var(--text-tertiary)]">{t('reports.reader.contents')}</div>
      <ul className="space-y-0.5 border-l border-[var(--border-subtle)]">
        {content.sections.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => jump(s.id)}
              className="-ml-px flex w-full gap-2 border-l border-transparent py-1 pl-3 text-left text-small text-[var(--text-tertiary)] transition-colors duration-micro hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
            >
              <span className="w-7 flex-shrink-0 tabular-nums">{s.number}</span>
              <span className="min-w-0 flex-1">{s.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
