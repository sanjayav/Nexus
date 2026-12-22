/**
 * CSV export, shared by the API (audit / export downloads) and the SPA
 * (src/lib/csv.ts downloads). One implementation so both ends write the same
 * bytes: UTF-8 BOM (Excel on Chinese Windows), RFC 4180 quoting, CRLF.
 */
/**
 * UTF-8 byte-order mark. Excel (notably on Chinese Windows, where the ANSI
 * code page is GBK) only treats a CSV as UTF-8 when it starts with a BOM;
 * without it Chinese text opens as mojibake.
 */
export const CSV_BOM = '\uFEFF'

/** RFC 4180 cell: quote when the value contains a quote, comma or newline, or
 *  has leading/trailing whitespace; inner quotes are doubled. Objects are
 *  serialised as JSON. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return ''
  let s: string
  if (typeof v === 'string') s = v
  else if (v instanceof Date) s = v.toISOString()
  else if (typeof v === 'object') s = JSON.stringify(v)
  else if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint') s = v.toString()
  else s = ''
  if (/["\n\r,]/.test(s) || /^\s|\s$/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

/** Join rows into CSV text (CRLF line endings, per RFC 4180) with a BOM. */
export function toCsv(rows: ReadonlyArray<ReadonlyArray<unknown>>): string {
  return CSV_BOM + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
