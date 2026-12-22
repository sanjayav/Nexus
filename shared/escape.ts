/** Escaping for text interpolated into markup. One implementation each, used by e-mail, notifications and iXBRL. */

const HTML: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const XML: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }

/** HTML text or attribute value (e-mail bodies). */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => HTML[c] ?? c)
}

/** XML / XHTML text or attribute value (iXBRL, XBRL). */
export function escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => XML[c] ?? c)
}
