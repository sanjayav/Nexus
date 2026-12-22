// Scope 3 calculator registry — one entry per GHG Protocol Scope 3 category (1–15).
// Types live in ./types and shared constants in ./constants (leaf modules) so the
// category modules never import this file — no circular import at evaluation time.

export * from './types'
export * from './constants'

import type { Scope3Calculator } from './types'
import { cat01 } from './cat01_purchasedGoods'
import { cat02 } from './cat02_capitalGoods'
import { cat03 } from './cat03_fuelEnergy'
import { cat04 } from './cat04_upstreamTransport'
import { cat05 } from './cat05_wasteOperations'
import { cat06 } from './cat06_businessTravel'
import { cat07 } from './cat07_employeeCommuting'
import { cat08 } from './cat08_upstreamLeased'
import { cat09 } from './cat09_downstreamTransport'
import { cat10 } from './cat10_processingSoldProducts'
import { cat11 } from './cat11_useSoldProducts'
import { cat12 } from './cat12_endOfLife'
import { cat13 } from './cat13_downstreamLeased'
import { cat14 } from './cat14_franchises'
import { cat15 } from './cat15_investments'

export const SCOPE3_CALCULATORS: Scope3Calculator[] = [
  cat01,
  cat02,
  cat03,
  cat04,
  cat05,
  cat06,
  cat07,
  cat08,
  cat09,
  cat10,
  cat11,
  cat12,
  cat13,
  cat14,
  cat15,
]

export function findScope3Calculator(id: string): Scope3Calculator | undefined {
  return SCOPE3_CALCULATORS.find((c) => c.id === id)
}
