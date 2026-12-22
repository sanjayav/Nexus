/**
 * Canonical JSON for report hashing.
 *
 * A frozen report version is identified by SHA-256(canonicalJson(content)).
 * The same bytes must come out whether the content was just built in memory or
 * read back from Postgres JSONB (which reorders keys and drops formatting), so:
 *
 *   - object keys are sorted (UTF-16 code-unit order, like Array.prototype.sort);
 *   - keys whose value is `undefined` are dropped (as JSON.stringify does);
 *   - no whitespace;
 *   - numbers must be finite. Report values are carried as decimal STRINGS
 *     (see ReportCitation.value), so no float formatting is ever hashed;
 *   - strings use JSON.stringify escaping.
 *
 * Pure and isomorphic: hashing uses node:crypto on the server and SubtleCrypto
 * in the browser (the public verify page recomputes independently).
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null'
  switch (typeof value) {
    case 'string':
      return JSON.stringify(value)
    case 'boolean':
      return value ? 'true' : 'false'
    case 'number':
      if (!Number.isFinite(value)) throw new Error('canonicalJson: non-finite number')
      return JSON.stringify(value)
    case 'object': {
      if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? 'null' : canonicalJson(v))).join(',')}]`
      const obj = value as Record<string, unknown>
      const keys = Object.keys(obj)
        .filter((k) => obj[k] !== undefined)
        .sort()
      return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`
    }
    default:
      throw new Error(`canonicalJson: unsupported type ${typeof value}`)
  }
}

/** Lower-case hex SHA-256 of a UTF-8 string, in the browser (SubtleCrypto). */
export async function sha256HexBrowser(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}
