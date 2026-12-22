/**
 * Spreadsheet evidence → plain text for the AI extractor (api/ai/extract-evidence.ts).
 *
 * The model reads spreadsheets as text: every sheet is flattened to a
 * tab-separated block under a `=== Sheet: <name> ===` header, one line per
 * non-empty row. Cells render as the value a person sees in Excel:
 *   formula        → its cached result (never the formula text)
 *   rich text      → the concatenated runs
 *   hyperlink      → the link text
 *   date           → YYYY-MM-DD (UTC; Excel stores dates without a zone)
 *   error          → the error code, e.g. #DIV/0!
 * Output is capped so a very large workbook cannot blow the request size.
 */
import type { CellValue } from 'exceljs'

/** ~60 KB of text: enough for any bill or meter export, small enough for one model request. */
export const SPREADSHEET_TEXT_MAX_CHARS = 60_000

export function isSpreadsheetType(mimeType: string | null, filename: string): boolean {
  if (mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') return true
  if (mimeType === 'application/vnd.ms-excel') return true
  return /\.xlsx?$/i.test(filename)
}

/** The text Excel would show for one cell value. */
export function cellText(v: CellValue | { richText: Array<{ text: string }> }): string {
  if (v == null) return ''
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10)
  if (typeof v !== 'object') return String(v)
  if ('richText' in v) return v.richText.map((r) => r.text).join('')
  // A hyperlink's text can itself be rich text in files Excel wrote, whatever the typings say.
  if ('hyperlink' in v) return cellText(v.text)
  if ('error' in v) return v.error
  if ('formula' in v || 'sharedFormula' in v) return cellText(v.result ?? null)
  return ''
}

/** Flattens every worksheet of an .xlsx file to tab-separated text (see the module comment). */
export async function spreadsheetToText(buf: Buffer, maxChars = SPREADSHEET_TEXT_MAX_CHARS): Promise<string> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf as unknown as ArrayBuffer)
  const lines: string[] = []
  wb.worksheets.forEach((ws) => {
    lines.push(`=== Sheet: ${ws.name} ===`)
    ws.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = []
      row.eachCell({ includeEmpty: true }, (cell) => {
        cells.push(cellText(cell.value))
      })
      lines.push(cells.join('\t'))
    })
  })
  const joined = lines.join('\n')
  return joined.length > maxChars ? joined.slice(0, maxChars) + '\n…[truncated]' : joined
}
