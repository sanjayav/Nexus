/**
 * Section editor model: blocks ↔ contentEditable DOM. A figure is an atomic
 * chip that round-trips as a citation id, never as typed text.
 */
import {
  blocksToText,
  chipNode,
  citedIds,
  domToBlocks,
  insertChipAtCaret,
  renderBlocks,
} from '../../features/reports/editorModel'

const view = () => ({ text: '273,744 吨二氧化碳当量', tone: 'ok' as const, title: '范围二' })

describe('editor model', () => {
  it('round-trips text and citations through the DOM', () => {
    const root = document.createElement('div')
    const blocks = [
      {
        id: 'b1',
        type: 'p' as const,
        runs: [
          { t: 'text' as const, text: '范围二排放为 ' },
          { t: 'cite' as const, id: 'c1' },
          { t: 'text' as const, text: '。' },
        ],
      },
      { id: 'b2', type: 'h' as const, runs: [{ t: 'text' as const, text: '目标' }] },
    ]
    renderBlocks(root, blocks, view, true)
    expect(root.querySelector('[data-cite="c1"]')?.getAttribute('contenteditable')).toBe('false')
    expect(domToBlocks(root)).toEqual(blocks)
  })

  it('never stores the chip text, only the citation id', () => {
    const root = document.createElement('div')
    renderBlocks(root, [{ id: 'b1', type: 'p', runs: [{ t: 'cite', id: 'c9' }] }], view, false)
    const out = domToBlocks(root)
    expect(JSON.stringify(out)).not.toContain('273,744')
    expect(citedIds(out)).toEqual(['c9'])
  })

  it('wraps loose text (browser typing into an empty editor) into a paragraph and normalises nbsp', () => {
    const root = document.createElement('div')
    root.append(document.createTextNode('第一段 文字'))
    const div = document.createElement('div')
    div.textContent = '第二段'
    root.append(div)
    const out = domToBlocks(root)
    expect(out.map((b) => b.runs)).toEqual([[{ t: 'text', text: '第一段 文字' }], [{ t: 'text', text: '第二段' }]])
  })

  it('inserts a chip at the end when there is no caret, then keeps typing possible', () => {
    const root = document.createElement('div')
    renderBlocks(root, [{ id: 'b1', type: 'p', runs: [{ t: 'text', text: '排放为' }] }], view, true)
    insertChipAtCaret(root, chipNode('c2', view(), true), null)
    const out = domToBlocks(root)
    expect(out[0].runs.map((r) => r.t)).toEqual(['text', 'cite', 'text'])
    expect(blocksToText(out, () => '[X]')).toBe('排放为[X] ')
  })
})
