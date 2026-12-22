/**
 * Report generator — renders a report to PDF via @react-pdf/renderer and
 * returns the bytes + SHA-256, and anchors a digest to OpenTimestamps.
 *
 * The renderer input always comes from a frozen report version
 * (server/reports/render.ts → reportInputFromContent); nothing here reads live
 * data. Language: server/reports/i18n.ts; fonts: server/reports/fonts.ts.
 */
import { pdf } from '@react-pdf/renderer'
import * as crypto from 'crypto'
import React from 'react'
import { ReportDocument, type ReportInput } from './pdf.js'
import { registerReportFonts } from './fonts.js'
import { prepareHantHK } from '../../shared/zhHant.js'

/** Render the PDF → Buffer. Returns bytes + sha256. */
export async function renderReportPdf(
  input: ReportInput,
): Promise<{ bytes: Buffer; sha256: string; byteLength: number }> {
  registerReportFonts()
  if (input.script === 'hant') await prepareHantHK()
  const instance = pdf(React.createElement(ReportDocument, { input }) as any)
  const stream = await instance.toBlob()
  const arrayBuffer = await stream.arrayBuffer()
  const bytes = Buffer.from(arrayBuffer)
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex')
  return { bytes, sha256, byteLength: bytes.length }
}

/** Anchor a 32-byte SHA-256 digest to OpenTimestamps calendar. Returns receipt bytes + tip hash. */
export async function anchorPdfToOts(
  sha256Hex: string,
): Promise<{ receipt: Buffer; calendarUrl: string; anchoredAt: Date } | null> {
  const calendarUrl = 'https://a.pool.opentimestamps.org/digest'
  const digest = Buffer.from(sha256Hex, 'hex')
  if (digest.length !== 32) return null
  // Tests never call out to the public calendar; the hash is stored either way and can be anchored later.
  if (process.env.NEXUS_OTS === 'off' || process.env.VITEST) return null
  try {
    const res = await fetch(calendarUrl, {
      signal: AbortSignal.timeout(8000),
      method: 'POST',
      headers: {
        Accept: 'application/vnd.opentimestamps.v1',
        'Content-Type': 'application/vnd.opentimestamps.v1',
        'User-Agent': 'aeiforo-esg-platform/1.0',
      },
      body: digest,
    })
    if (!res.ok) return null
    const receipt = Buffer.from(await res.arrayBuffer())
    return { receipt, calendarUrl, anchoredAt: new Date() }
  } catch {
    return null
  }
}

/** 24-char URL-safe verification token. */
export function generateVerificationToken(): string {
  return crypto.randomBytes(18).toString('base64url')
}
