/**
 * PDF evidence → input a model without PDF support can read
 * (server/ai/providers/openaiCompatible.ts).
 *
 * Dependency-free and deliberately small. It reads the two things an evidence
 * PDF usually is:
 *   - a digital document (an e-fapiao, a utility bill exported by the
 *     supplier): the text layer is decoded from the page content streams,
 *     through each font's ToUnicode map (how Chinese text is stored);
 *   - a scan: every page is one embedded JPEG (DCTDecode); those bytes are
 *     returned as images for a vision model.
 *
 * Not handled: encrypted PDFs, fonts without a ToUnicode map (their text is
 * skipped), page images in formats other than JPEG, and layout (text comes
 * out in content-stream order, one line per text line). A PDF that yields
 * neither text nor images is reported as unreadable by the caller.
 *
 * Uploaded files are untrusted: decompression is bounded per stream, per file
 * and in the number of streams (PDF_INFLATE_LIMITS), so a deflate bomb cannot
 * exhaust memory. A file over any limit is treated as unreadable.
 */
import { inflateSync } from 'node:zlib'

/** As much text as the spreadsheet path sends: enough for any bill, small enough for one request. */
export const PDF_TEXT_MAX_CHARS = 60_000
/** Fewer letters, digits or Han characters than this is treated as "no text layer". */
const MIN_TEXT_CHARS = 40
const MAX_IMAGES = 4
const MIN_IMAGE_BYTES = 20_000
const MAX_IMAGE_BYTES = 4 * 1024 * 1024

/** Decompression limits for one uploaded PDF. */
export const PDF_INFLATE_LIMITS = {
  /** Inflated size of one Flate stream. */
  perStreamBytes: 8 * 1024 * 1024,
  /** Inflated bytes across every stream of the file. */
  totalBytes: 32 * 1024 * 1024,
  /** Flate streams inflated per file. */
  streams: 2000,
} as const
export type PdfInflateLimits = { [K in keyof typeof PDF_INFLATE_LIMITS]: number }

/** A stream, or the file as a whole, inflates past PDF_INFLATE_LIMITS. */
class PdfLimitExceeded extends Error {}

/** What one file has inflated so far. */
interface InflateBudget {
  limits: PdfInflateLimits
  bytes: number
  streams: number
}

export interface PdfModelInput {
  /** The text layer, or null when the PDF has none worth sending. */
  text: string | null
  /** Embedded JPEG page images (only filled when there is no text layer). */
  images: Buffer[]
}

interface PdfObject {
  dict: string
  stream: Buffer | null
}

const WS = /[\s\0]/

/** End index (exclusive) of the `<< … >>` dictionary that starts at `from`, or -1. */
function dictEnd(s: string, from: number): number {
  let depth = 0
  let i = from
  while (i < s.length) {
    const c = s.charAt(i)
    if (c === '(') {
      // Literal string: skip to its closing parenthesis (nested, with escapes).
      let level = 1
      i++
      while (i < s.length && level > 0) {
        if (s.charAt(i) === '\\') i++
        else if (s.charAt(i) === '(') level++
        else if (s.charAt(i) === ')') level--
        i++
      }
      continue
    }
    if (c === '<' && s.charAt(i + 1) === '<') {
      depth++
      i += 2
      continue
    }
    if (c === '>' && s.charAt(i + 1) === '>') {
      depth--
      i += 2
      if (depth === 0) return i
      continue
    }
    i++
  }
  return -1
}

/** Inflate one stream within the file's budget. Corrupt data → null; over a limit → PdfLimitExceeded. */
function inflate(data: Buffer, budget: InflateBudget): Buffer | null {
  if (++budget.streams > budget.limits.streams) throw new PdfLimitExceeded('too many compressed streams')
  const room = Math.min(budget.limits.perStreamBytes, budget.limits.totalBytes - budget.bytes)
  if (room <= 0) throw new PdfLimitExceeded('inflated size over the file limit')
  let out: Buffer
  try {
    out = inflateSync(data, { maxOutputLength: room })
  } catch (err) {
    // zlib stops at maxOutputLength and reports it; anything else is a corrupt stream.
    if ((err as { code?: unknown } | null)?.code === 'ERR_BUFFER_TOO_LARGE')
      throw new PdfLimitExceeded('inflated size over the stream limit')
    return null
  }
  budget.bytes += out.length
  return out
}

/** Every indirect object of the file, including those packed in object streams. */
function parseObjects(buf: Buffer, budget: InflateBudget): Map<number, PdfObject> {
  const s = buf.toString('latin1')
  const objects = new Map<number, PdfObject>()
  const re = /(\d+)\s+\d+\s+obj\b/g
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    const num = Number(m[1])
    let i = m.index + m[0].length
    while (i < s.length && WS.test(s.charAt(i))) i++
    if (s.startsWith('<<', i)) {
      const end = dictEnd(s, i)
      if (end < 0) continue
      const dict = s.slice(i, end)
      let j = end
      while (j < s.length && WS.test(s.charAt(j))) j++
      let stream: Buffer | null = null
      if (s.startsWith('stream', j)) {
        let start = j + 6
        if (s.charAt(start) === '\r') start++
        if (s.charAt(start) === '\n') start++
        const declared = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict)
        let stop = -1
        if (declared) {
          const at = start + Number(declared[1] ?? 0)
          if (/^\s*endstream/.test(s.slice(at, at + 20))) stop = at
        }
        if (stop < 0) {
          stop = s.indexOf('endstream', start)
          if (stop < 0) continue
          if (s.charAt(stop - 1) === '\n') stop--
          if (s.charAt(stop - 1) === '\r') stop--
        }
        stream = buf.subarray(start, stop)
        re.lastIndex = stop
      }
      objects.set(num, { dict, stream })
    } else {
      const end = s.indexOf('endobj', i)
      if (end < 0) continue
      objects.set(num, { dict: s.slice(i, end).trim(), stream: null })
    }
  }
  // Objects packed in object streams (PDF 1.5+): "<num> <offset>" pairs, then the objects.
  for (const o of [...objects.values()]) {
    if (!o.stream || !/\/Type\s*\/ObjStm/.test(o.dict)) continue
    const data = /\/FlateDecode/.test(o.dict) ? inflate(o.stream, budget) : o.stream
    const first = Number(/\/First\s+(\d+)/.exec(o.dict)?.[1])
    const count = Number(/\/N\s+(\d+)/.exec(o.dict)?.[1])
    if (!data || !Number.isFinite(first) || !Number.isFinite(count)) continue
    const text = data.toString('latin1')
    const header = text.slice(0, first).trim().split(/\s+/).map(Number)
    for (let k = 0; k < count; k++) {
      const num = header[k * 2] ?? NaN
      const offset = header[k * 2 + 1] ?? NaN
      const next = (k + 1 < count ? header[k * 2 + 3] : undefined) ?? text.length - first
      if (!Number.isFinite(num) || !Number.isFinite(offset)) continue
      if (!objects.has(num)) objects.set(num, { dict: text.slice(first + offset, first + next).trim(), stream: null })
    }
  }
  return objects
}

function streamData(o: PdfObject, budget: InflateBudget): Buffer | null {
  if (!o.stream) return null
  const filter = /\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(o.dict)?.[1] ?? ''
  if (!filter) return o.stream
  // Only a single Flate filter is decoded; anything else (LZW, ASCII85 chains) is skipped.
  return /^\[?\s*\/FlateDecode\s*\]?$/.test(filter.trim()) ? inflate(o.stream, budget) : null
}

// ─── ToUnicode maps ────────────────────────────────────────────────────────

interface CMap {
  /** Bytes per character code. */
  width: number
  map: Map<number, string>
}

function utf16be(hex: string): string {
  let out = ''
  for (let i = 0; i + 4 <= hex.length; i += 4) out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16))
  return out
}

export function parseToUnicode(text: string): CMap {
  const map = new Map<number, string>()
  const space = /begincodespacerange\s*<([0-9a-fA-F]+)>/.exec(text)
  const width = space ? Math.max(1, (space[1] ?? '').length / 2) : 2
  for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const p of (block[1] ?? '').matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g))
      map.set(parseInt(p[1] ?? '', 16), utf16be(p[2] ?? ''))
  }
  for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const r of (block[1] ?? '').matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(\[[^\]]*\]|<[0-9a-fA-F]*>)/g)) {
      const lo = parseInt(r[1] ?? '', 16)
      const hi = Math.min(parseInt(r[2] ?? '', 16), lo + 0xffff)
      const target = r[3] ?? ''
      if (target.startsWith('[')) {
        const items = [...target.matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => utf16be(x[1] ?? ''))
        for (let c = lo; c <= hi && c - lo < items.length; c++) map.set(c, items[c - lo] ?? '')
      } else {
        const dst = target.slice(1, -1)
        const base = utf16be(dst)
        const last = base.charCodeAt(base.length - 1)
        for (let c = lo; c <= hi; c++) map.set(c, base.slice(0, -1) + String.fromCharCode(last + (c - lo)))
      }
    }
  }
  return { width, map }
}

// ─── Content streams ───────────────────────────────────────────────────────

const ESCAPES = new Map([
  ['n', 10],
  ['r', 13],
  ['t', 9],
  ['b', 8],
  ['f', 12],
])

function literalBytes(s: string, start: number): { bytes: number[]; end: number } {
  const bytes: number[] = []
  let level = 1
  let i = start + 1
  while (i < s.length) {
    const c = s.charAt(i)
    if (c === '\\') {
      const n = s.charAt(i + 1)
      const esc = ESCAPES.get(n)
      if (esc !== undefined) bytes.push(esc)
      else if (/[0-7]/.test(n)) {
        const oct = /^[0-7]{1,3}/.exec(s.slice(i + 1, i + 4))?.[0] ?? n
        bytes.push(parseInt(oct, 8) & 0xff)
        i += oct.length - 1
      } else if (n !== '\n' && n !== '\r') bytes.push(n.charCodeAt(0))
      i += 2
      continue
    }
    if (c === '(') level++
    if (c === ')' && --level === 0) return { bytes, end: i + 1 }
    bytes.push(c.charCodeAt(0))
    i++
  }
  return { bytes, end: s.length }
}

function decode(bytes: number[], font: CMap | undefined): string {
  if (!font) {
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      let out = ''
      for (let i = 2; i + 1 < bytes.length; i += 2)
        out += String.fromCharCode(((bytes[i] ?? 0) << 8) | (bytes[i + 1] ?? 0))
      return out
    }
    return String.fromCharCode(...bytes.filter((b) => b >= 32 || b === 9))
  }
  let out = ''
  for (let i = 0; i + font.width <= bytes.length; i += font.width) {
    let code = 0
    for (let k = 0; k < font.width; k++) code = (code << 8) | (bytes[i + k] ?? 0)
    out += font.map.get(code) ?? ''
  }
  return out
}

/** Text of one content stream, a line per text line. */
function contentText(src: string, fonts: Map<string, CMap>): string {
  let out = ''
  let font: CMap | undefined
  let lastName = ''
  let pending: number[] | null = null
  let inArray = false
  const emit = (bytes: number[]) => {
    out += decode(bytes, font)
  }
  const newline = () => {
    if (out && !out.endsWith('\n')) out += '\n'
  }
  let i = 0
  while (i < src.length) {
    const c = src.charAt(i)
    if (c === '%') {
      while (i < src.length && src.charAt(i) !== '\n') i++
    } else if (c === '(') {
      const lit = literalBytes(src, i)
      if (inArray) emit(lit.bytes)
      else pending = lit.bytes
      i = lit.end
      continue
    } else if (c === '<' && src.charAt(i + 1) !== '<') {
      const end = src.indexOf('>', i)
      if (end < 0) break
      const hex = src.slice(i + 1, end).replace(/\s+/g, '')
      const bytes: number[] = []
      for (let k = 0; k + 1 < hex.length; k += 2) bytes.push(parseInt(hex.slice(k, k + 2), 16))
      if (inArray) emit(bytes)
      else pending = bytes
      i = end + 1
      continue
    } else if (c === '[') inArray = true
    else if (c === ']') inArray = false
    else if (c === '/') {
      const name = /^\/([^\s/<>[\]()]+)/.exec(src.slice(i, i + 80))
      if (name) {
        lastName = name[1] ?? ''
        i += name[0].length
        continue
      }
    } else if (/[A-Za-z'"*]/.test(c)) {
      const op = /^[A-Za-z'"*]+/.exec(src.slice(i, i + 12))?.[0] ?? c
      if (op === 'Tf') font = fonts.get(lastName)
      else if (op === 'Tj' && pending) emit(pending)
      else if ((op === "'" || op === '"') && pending) {
        newline()
        emit(pending)
      } else if (op === 'T*' || op === 'Td' || op === 'TD' || op === 'Tm' || op === 'ET') newline()
      pending = null
      i += op.length
      continue
    } else if (inArray && (c === '-' || /\d/.test(c))) {
      // A large negative kerning value inside a TJ array is a word gap.
      const num = /^-?\d*\.?\d+/.exec(src.slice(i, i + 16))
      if (num) {
        if (Number(num[0]) < -200 && !out.endsWith(' ')) out += ' '
        i += num[0].length
        continue
      }
    }
    i++
  }
  return out
}

function refs(text: string): number[] {
  return [...text.matchAll(/(\d+)\s+\d+\s+R/g)].map((m) => Number(m[1]))
}

/** The value of `/Key` when it is a dictionary: inline, or through a reference. */
function dictValue(dict: string, key: string, objects: Map<number, PdfObject>): string | null {
  const at = dict.search(new RegExp(`/${key}(?![A-Za-z0-9])`))
  if (at < 0) return null
  let i = at + key.length + 1
  while (i < dict.length && WS.test(dict.charAt(i))) i++
  if (dict.startsWith('<<', i)) {
    const end = dictEnd(dict, i)
    return end < 0 ? null : dict.slice(i, end)
  }
  const ref = /^(\d+)\s+\d+\s+R/.exec(dict.slice(i, i + 30))
  return ref ? (objects.get(Number(ref[1]))?.dict ?? null) : null
}

function fontsOf(
  resources: string | null,
  objects: Map<number, PdfObject>,
  cache: Map<number, CMap | null>,
  budget: InflateBudget,
) {
  const fonts = new Map<string, CMap>()
  const fontDict = resources ? dictValue(resources, 'Font', objects) : null
  if (!fontDict) return fonts
  for (const m of fontDict.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
    const num = Number(m[2])
    if (!cache.has(num)) {
      const tu = /\/ToUnicode\s+(\d+)\s+\d+\s+R/.exec(objects.get(num)?.dict ?? '')
      const data = tu ? objects.get(Number(tu[1])) : undefined
      const bytes = data ? streamData(data, budget) : null
      cache.set(num, bytes ? parseToUnicode(bytes.toString('latin1')) : null)
    }
    const cmap = cache.get(num)
    if (cmap && m[1]) fonts.set(m[1], cmap)
  }
  return fonts
}

function extractText(objects: Map<number, PdfObject>, budget: InflateBudget): string {
  const cache = new Map<number, CMap | null>()
  const pages = [...objects.entries()].filter(([, o]) => /\/Type\s*\/Page(?![a-zA-Z])/.test(o.dict))
  let out = ''
  for (const [, page] of pages) {
    let resources = dictValue(page.dict, 'Resources', objects)
    if (!resources) {
      // Inherited from the page tree.
      const parent = /\/Parent\s+(\d+)\s+\d+\s+R/.exec(page.dict)
      const parentDict = parent ? objects.get(Number(parent[1]))?.dict : undefined
      resources = parentDict ? dictValue(parentDict, 'Resources', objects) : null
    }
    const fonts = fontsOf(resources, objects, cache, budget)
    const contents = /\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/.exec(page.dict)?.[1] ?? ''
    for (const num of refs(contents)) {
      const o = objects.get(num)
      const data = o ? streamData(o, budget) : null
      if (data) out += contentText(data.toString('latin1'), fonts)
      if (out.length > PDF_TEXT_MAX_CHARS) break
    }
    if (!out.endsWith('\n')) out += '\n'
    if (out.length > PDF_TEXT_MAX_CHARS) break
  }
  return out
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, PDF_TEXT_MAX_CHARS)
}

function extractImages(objects: Map<number, PdfObject>): Buffer[] {
  const images: Buffer[] = []
  for (const o of objects.values()) {
    if (!o.stream || !/\/Subtype\s*\/Image/.test(o.dict)) continue
    if (!/\/Filter\s*(\[\s*)?\/DCTDecode\s*\]?/.test(o.dict)) continue
    if (o.stream.length < MIN_IMAGE_BYTES || o.stream.length > MAX_IMAGE_BYTES) continue
    // JPEG start-of-image marker: anything else is not a plain DCT stream.
    if (o.stream[0] !== 0xff || o.stream[1] !== 0xd8) continue
    images.push(Buffer.from(o.stream))
    if (images.length >= MAX_IMAGES) break
  }
  return images
}

export function pdfToModelInput(buf: Buffer, limits: PdfInflateLimits = PDF_INFLATE_LIMITS): PdfModelInput {
  if (buf.subarray(0, 1024).toString('latin1').indexOf('%PDF-') < 0) return { text: null, images: [] }
  // Encrypted documents cannot be read without the key.
  if (/\/Encrypt\s+\d+\s+\d+\s+R/.test(buf.subarray(Math.max(0, buf.length - 4096)).toString('latin1')))
    return { text: null, images: [] }
  const budget: InflateBudget = { limits, bytes: 0, streams: 0 }
  try {
    const objects = parseObjects(buf, budget)
    const text = extractText(objects, budget)
    const meaningful = (text.match(/[\p{L}\p{N}]/gu) ?? []).length
    if (meaningful >= MIN_TEXT_CHARS) return { text, images: [] }
    return { text: null, images: extractImages(objects) }
  } catch (err) {
    // A decompression bomb (or a file built like one) is not read at all.
    if (err instanceof PdfLimitExceeded) return { text: null, images: [] }
    throw err
  }
}
