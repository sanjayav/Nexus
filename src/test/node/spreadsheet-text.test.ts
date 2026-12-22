/**
 * Spreadsheet evidence → text for the AI extractor (server/ai/spreadsheetText.ts):
 * a real .xlsx written with exceljs is read back through the same path the
 * route uses, so a dependency change to the xlsx reader (or its zip/uuid
 * overrides in package.json) cannot silently change what the model sees.
 */
import { describe, it, expect } from 'vitest'
import ExcelJS from 'exceljs'
import { cellText, isSpreadsheetType, spreadsheetToText } from '../../../server/ai/spreadsheetText'

async function workbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  const bill = wb.addWorksheet('Electricity')
  bill.addRow(['Site', 'Period', 'kWh', 'Doubled', 'Note'])
  bill.addRow([
    'Shanghai plant',
    new Date(Date.UTC(2026, 2, 31)),
    120,
    { formula: 'C2*2', result: 240 },
    { richText: [{ text: '峰' }, { text: '谷电价' }] },
  ])
  bill.addRow([
    'Suzhou plant',
    null,
    80.5,
    { formula: 'C3/0', result: { error: '#DIV/0!' } },
    { text: 'portal', hyperlink: 'https://example.com/bill' },
  ])
  bill.addRow([])
  bill.addRow([true, '', 'end'])
  const gas = wb.addWorksheet('燃气')
  gas.addRow(['立方米', 1500])
  return Buffer.from(await wb.xlsx.writeBuffer())
}

describe('spreadsheet evidence as text', () => {
  it('flattens every sheet to tab-separated rows showing what Excel displays', async () => {
    const text = await spreadsheetToText(await workbook())
    expect(text).toBe(
      [
        '=== Sheet: Electricity ===',
        'Site\tPeriod\tkWh\tDoubled\tNote',
        'Shanghai plant\t2026-03-31\t120\t240\t峰谷电价',
        'Suzhou plant\t\t80.5\t#DIV/0!\tportal',
        'true\t\tend',
        '=== Sheet: 燃气 ===',
        '立方米\t1500',
      ].join('\n'),
    )
  })

  it('caps very large workbooks and says so', async () => {
    const text = await spreadsheetToText(await workbook(), 40)
    expect(text).toBe('=== Sheet: Electricity ===\nSite\tPeriod\tk\n…[truncated]')
  })

  it('rejects a file that is not a workbook (the route answers spreadsheet_unreadable)', async () => {
    await expect(spreadsheetToText(Buffer.from('not a zip file'))).rejects.toThrow()
  })

  it('renders each kind of cell value', () => {
    expect(cellText(null)).toBe('')
    expect(cellText(undefined)).toBe('')
    expect(cellText(0)).toBe('0')
    expect(cellText(false)).toBe('false')
    expect(cellText(new Date(Date.UTC(2026, 0, 5)))).toBe('2026-01-05')
    expect(cellText({ formula: 'A1', result: new Date(Date.UTC(2026, 11, 1)) })).toBe('2026-12-01')
    expect(cellText({ sharedFormula: 'A1', result: 7 })).toBe('7')
    expect(cellText({ formula: 'A1' })).toBe('')
    expect(
      cellText({ text: { richText: [{ text: 'a' }, { text: 'b' }] } as unknown as string, hyperlink: 'https://x' }),
    ).toBe('ab')
    expect(cellText({ error: '#N/A' })).toBe('#N/A')
  })

  it('recognises spreadsheets by type or by extension', () => {
    expect(isSpreadsheetType('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'x.bin')).toBe(true)
    expect(isSpreadsheetType('application/vnd.ms-excel', 'x')).toBe(true)
    expect(isSpreadsheetType(null, 'Bill-Q1.XLSX')).toBe(true)
    expect(isSpreadsheetType('application/pdf', 'bill.pdf')).toBe(false)
  })
})
