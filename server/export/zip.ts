/**
 * Zip writer for streamed exports.
 *
 * archiver 8 is ESM-only and exports format classes (ZipArchive, TarArchive,
 * JsonArchive) instead of the v6 factory function; @types/archiver 8 describes
 * exactly that API, so the class is imported and constructed directly.
 */
import { ZipArchive, type Archiver } from 'archiver'

export type { Archiver }

/** A deflate zip stream; pipe it to the response, append entries, then finalize(). */
export function createZip(level = 6): Archiver {
  return new ZipArchive({ zlib: { level } })
}
