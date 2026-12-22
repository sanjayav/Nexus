/** Client checks for "Request full platform", mirroring shared/contracts/billing.ts fullPlatformRequestBody. */
const PHONE = /^[0-9+()\-.\s]*$/
export const MESSAGE_MAX = 2000

export type RequestField = 'seats' | 'phone' | 'message'

export function validateRequest(v: {
  seats: string
  phone: string
  message: string
}): Partial<Record<RequestField, true>> {
  const out: Partial<Record<RequestField, true>> = {}
  const seats = v.seats.trim()
  if (seats && (!/^\d+$/.test(seats) || Number(seats) < 1 || Number(seats) > 100_000)) out.seats = true
  if (v.phone.trim().length > 40 || !PHONE.test(v.phone.trim())) out.phone = true
  if (v.message.trim().length > MESSAGE_MAX) out.message = true
  return out
}
