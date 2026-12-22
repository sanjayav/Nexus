/**
 * /api/billing contracts: the organisation's trial and its request for the
 * full platform. No prices and no plan tiers cross this boundary.
 */
import { z } from 'zod'
import { PLANS } from '../subscription.js'

/** POST /api/billing — request the full platform (organisation administrators). */
export const fullPlatformRequestBody = z.object({
  seats: z.number().int().min(1).max(100_000).optional().nullable(),
  message: z.string().trim().max(2000).optional().nullable(),
  contactPhone: z
    .string()
    .trim()
    .max(40)
    .regex(/^[0-9+()\-.\s]*$/)
    .optional()
    .nullable(),
})
export type FullPlatformRequestBody = z.infer<typeof fullPlatformRequestBody>

export const subscriptionDto = z.object({
  plan: z.enum(PLANS),
  state: z.enum(['trial', 'trial_expired', 'active']),
  trialEndsAt: z.string().nullable(),
  daysLeft: z.number().int().nullable(),
  upgradeRequested: z.boolean(),
  trialStartedAt: z.string().nullable(),
  signupSource: z.enum(['operator', 'self_serve']),
})
export type SubscriptionDto = z.infer<typeof subscriptionDto>

export const upgradeRequestDto = z.object({
  id: z.string(),
  status: z.enum(['open', 'contacted', 'converted', 'declined']),
  seats: z.number().int().nullable(),
  message: z.string().nullable(),
  contactPhone: z.string().nullable(),
  createdAt: z.string(),
  requestedBy: z.object({ id: z.string(), name: z.string(), email: z.string() }).nullable(),
})
export type UpgradeRequestDto = z.infer<typeof upgradeRequestDto>

/** GET /api/billing */
export const billingViewDto = z.object({
  subscription: subscriptionDto,
  openRequest: upgradeRequestDto.nullable(),
  canRequest: z.boolean(),
})
export type BillingViewDto = z.infer<typeof billingViewDto>

/** POST /api/billing → 201 */
export const fullPlatformRequestedDto = z.object({
  request: upgradeRequestDto.nullable(),
  subscription: subscriptionDto.nullable(),
  salesNotified: z.boolean(),
  confirmationSent: z.boolean(),
})
export type FullPlatformRequestedDto = z.infer<typeof fullPlatformRequestedDto>
