import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../ui'
import { hasPermission } from '../../lib/rbac'
import type { HomeResponse } from '../../../shared/home'
import { HOME_LAYOUT, WIDE, type BlockKey } from './model'
import MineBlock from './blocks/MineBlock'
import QueueBlock from './blocks/QueueBlock'
import ProgressBlock from './blocks/ProgressBlock'
import OverdueBlock from './blocks/OverdueBlock'
import { AccessBlock, SetupBlock } from './blocks/AdminBlocks'
import { ChaptersBlock, SignaturesBlock } from './blocks/ReportBlocks'
import { AuditorBlock, OperatorBlock, SummaryBlock } from './blocks/SummaryBlocks'

/**
 * The persona's blocks, in HOME_LAYOUT order. A block renders only when the
 * server sent its data (permissions decide that), and secondary blocks hide
 * when they would be empty for this persona. `listed` names the queue that
 * "Needs you" already shows row by row; that block is left out.
 */
export default function HomeBlocks({
  data,
  can,
  perms,
  listed = null,
}: {
  data: HomeResponse
  can: (to: string) => boolean
  perms: string[]
  listed?: BlockKey | null
}) {
  const { t } = useTranslation()
  const today = data.generatedAt.slice(0, 10)
  const canChase = ['workflow.review', 'workflow.approve', 'admin.assignments'].some((p) => hasPermission(perms, p))
  const waitingSignature = (data.signatures ?? []).some((s) => !s.signedByMe)

  const render = (k: BlockKey): ReactNode => {
    if (k === listed) return null
    switch (k) {
      case 'operator':
        return data.operator ? <OperatorBlock operator={data.operator} can={can} /> : null
      case 'setup':
        return data.setup ? <SetupBlock setup={data.setup} can={can} /> : null
      case 'access':
        return data.access ? <AccessBlock access={data.access} can={can} /> : null
      case 'mine':
        if (!data.mine) return null
        // Secondary on other homes: shown only when the user has items of their own.
        if (data.persona !== 'contributor' && data.mine.counts.total === 0) return null
        return <MineBlock mine={data.mine} can={can} today={today} />
      case 'review':
        if (!data.review) return null
        if (data.persona === 'contributor' && data.review.count === 0) return null
        return <QueueBlock queue={data.review} can={can} />
      case 'approval':
        if (!data.approval) return null
        if (data.persona !== 'approver' && data.persona !== 'admin' && data.approval.count === 0) return null
        return <QueueBlock queue={data.approval} can={can} />
      case 'progress':
        return data.progress ? <ProgressBlock progress={data.progress} can={can} /> : null
      case 'overdue':
        return data.progress ? <OverdueBlock owners={data.progress.overdueByOwner} canChase={canChase} /> : null
      case 'chapters':
        if (!data.chapters) return null
        if (data.persona !== 'author' && data.chapters.length === 0) return null
        return <ChaptersBlock chapters={data.chapters} can={can} />
      case 'signatures':
        // The executive lead already says when nothing needs a signature.
        if (!data.signatures || data.signatures.length === 0) return null
        return <SignaturesBlock signatures={data.signatures} can={can} />
      case 'summary':
        return data.summary ? (
          <SummaryBlock
            summary={data.summary}
            deadlines={data.deadlines}
            nothingForYou={data.persona === 'board' && !waitingSignature}
            can={can}
          />
        ) : null
      case 'auditor':
        return data.auditor ? <AuditorBlock auditor={data.auditor} can={can} /> : null
    }
  }

  const blocks = HOME_LAYOUT[data.persona].map((k) => ({ k, node: render(k) })).filter((b) => b.node)
  if (blocks.length === 0) {
    return <EmptyState variant="empty" art="noData" title={t('home.empty.title')} body={t('home.empty.body')} />
  }
  // Narrow blocks pair up side by side; the odd one out of a run takes the full row.
  const full = new Set<number>()
  let run: number[] = []
  const flush = () => {
    if (run.length % 2 === 1) full.add(run[run.length - 1])
    run = []
  }
  blocks.forEach((b, i) => {
    if (WIDE.has(b.k)) {
      flush()
      full.add(i)
    } else run.push(i)
  })
  flush()
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-stretch">
      {blocks.map((b, i) => (
        <div key={b.k} className={full.has(i) ? 'lg:col-span-2 min-w-0' : 'min-w-0 flex [&>*]:flex-1'}>
          {b.node}
        </div>
      ))}
    </div>
  )
}
