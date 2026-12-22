/**
 * Section editor model: the DOM of the contentEditable surface ↔ the stored
 * blocks (shared/reports/lifecycle.ts). Figures are never text: a citation is
 * an atomic, non-editable chip (`<span data-cite="<id>">`) whose label is
 * re-rendered from the server on every load, so the author cannot type over a
 * number and the stored text never contains one.
 */
import type { Block, Run } from '../../../shared/reports/lifecycle'

let seq = 0
export const newBlockId = () => `b${Date.now().toString(36)}${(seq++).toString(36)}`

const BLOCK_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'LI', 'BLOCKQUOTE'])

function pushText(runs: Run[], text: string) {
  if (!text) return
  const last = runs.length > 0 ? runs[runs.length - 1] : undefined
  if (last?.t === 'text') last.text += text
  else runs.push({ t: 'text', text })
}

function collectRuns(node: Node, runs: Run[]) {
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      pushText(runs, (child.textContent ?? '').replace(/\u200b/g, '').replace(/\u00a0/g, ' '))
      return
    }
    if (!(child instanceof HTMLElement)) return
    const cite = child.dataset.cite
    if (cite) {
      runs.push({ t: 'cite', id: cite })
      return
    }
    if (child.tagName === 'BR') {
      pushText(runs, ' ')
      return
    }
    collectRuns(child, runs)
  })
}

/** Read the editor DOM into blocks. Top-level text is wrapped into a paragraph. */
export function domToBlocks(root: HTMLElement): Block[] {
  const blocks: Block[] = []
  let loose: Run[] = []
  const flushLoose = () => {
    if (loose.some((r) => r.t === 'cite' || r.text.trim())) blocks.push({ id: newBlockId(), type: 'p', runs: loose })
    loose = []
  }
  root.childNodes.forEach((child) => {
    if (child instanceof HTMLElement && BLOCK_TAGS.has(child.tagName) && !child.dataset.cite) {
      flushLoose()
      const runs: Run[] = []
      collectRuns(child, runs)
      const type = /^H[1-4]$/.test(child.tagName) ? 'h' : 'p'
      if (runs.some((r) => r.t === 'cite' || r.text.trim()))
        blocks.push({ id: child.dataset.block || newBlockId(), type, runs })
    } else {
      const wrapper = document.createElement('span')
      wrapper.appendChild(child.cloneNode(true))
      collectRuns(wrapper, loose)
    }
  })
  flushLoose()
  return blocks
}

export interface ChipView {
  text: string
  tone: 'ok' | 'pending' | 'stale'
  title: string
}

/** Render blocks into the editor root (DOM nodes, never innerHTML with user text). */
export function renderBlocks(root: HTMLElement, blocks: Block[], chip: (id: string) => ChipView, editable: boolean) {
  root.replaceChildren()
  for (const b of blocks) {
    const el = document.createElement(b.type === 'h' ? 'h3' : 'p')
    el.dataset.block = b.id
    for (const r of b.runs) {
      if (r.t === 'text') el.appendChild(document.createTextNode(r.text))
      else el.appendChild(chipNode(r.id, chip(r.id), editable))
    }
    root.appendChild(el)
  }
  if (editable && blocks.length === 0) {
    const p = document.createElement('p')
    p.appendChild(document.createElement('br'))
    root.appendChild(p)
  }
}

export const CHIP_CLASS: Record<ChipView['tone'], string> = {
  ok: 'mx-0.5 px-1.5 py-px [box-decoration-break:clone] rounded-[var(--radius-sm)] border border-[var(--status-success-line)] bg-[var(--status-success-soft)] text-[var(--text-primary)] font-medium whitespace-nowrap',
  pending:
    'mx-0.5 px-1.5 py-px [box-decoration-break:clone] rounded-[var(--radius-sm)] border border-dashed border-[var(--status-warning)] text-[var(--status-warning)] font-medium',
  stale:
    'mx-0.5 px-1.5 py-px [box-decoration-break:clone] rounded-[var(--radius-sm)] border border-[var(--status-warning)] bg-[var(--status-warning-soft)] text-[var(--text-primary)] font-medium whitespace-nowrap',
}

export function chipNode(id: string, view: ChipView, editable: boolean): HTMLSpanElement {
  const span = document.createElement('span')
  span.dataset.cite = id
  span.dataset.tone = view.tone
  span.className = CHIP_CLASS[view.tone]
  span.title = view.title
  if (editable) span.setAttribute('contenteditable', 'false')
  span.textContent = view.text
  return span
}

/** Insert a chip at the caret inside `root` (or at the end), followed by a space so typing can continue. */
export function insertChipAtCaret(root: HTMLElement, node: HTMLSpanElement, saved: Range | null) {
  const range = saved && root.contains(saved.commonAncestorContainer) ? saved : null
  if (range) {
    range.deleteContents()
    range.insertNode(node)
  } else {
    let last = root.lastElementChild as HTMLElement | null
    if (!last || !BLOCK_TAGS.has(last.tagName)) {
      last = document.createElement('p')
      root.appendChild(last)
    }
    last.querySelector('br:last-child')?.remove()
    last.appendChild(node)
  }
  const space = document.createTextNode('\u00a0')
  node.after(space)
  const sel = window.getSelection()
  if (sel) {
    const r = document.createRange()
    r.setStartAfter(space)
    r.collapse(true)
    sel.removeAllRanges()
    sel.addRange(r)
  }
}

/** Plain-text rendering of blocks (read-only views, tests). */
export function blocksToText(blocks: Block[], chip: (id: string) => string): string {
  return blocks.map((b) => b.runs.map((r) => (r.t === 'text' ? r.text : chip(r.id))).join('')).join('\n')
}

/** Citation ids present in blocks. */
export function citedIds(blocks: Block[]): string[] {
  return [
    ...new Set(
      blocks.flatMap((b) => b.runs.filter((r): r is { t: 'cite'; id: string } => r.t === 'cite').map((r) => r.id)),
    ),
  ]
}
