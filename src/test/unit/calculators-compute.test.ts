/**
 * POST /api/calculators/compute runs the same Scope 3 arithmetic as the
 * calculator page (shared/calc/scope3.ts), takes library factors from the
 * organisation's emission-factor table, and never computes with a placeholder.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeFakeSql, mockReq, mockRes, type FakeSql } from './fake-sql'
import { cat01 } from '../../calculators/scope3/cat01_purchasedGoods'
import { cat06 } from '../../calculators/scope3/cat06_businessTravel'
import { cat07 } from '../../calculators/scope3/cat07_employeeCommuting'
import type { Scope3ComputeContext } from '../../calculators/scope3'

let fakeSql: FakeSql
let factors: Array<Record<string, unknown>> = []

vi.mock('../../../server/platform/db', async (orig) => ({ ...(await orig<object>()), getDb: () => fakeSql }))
vi.mock('../../../server/auth/principal', async (orig) => {
  const { principalModule } = await import('./fake-principal')
  return principalModule(await orig<object>(), { org: 'org-a', permissions: ['calculators.edit'] })
})

beforeEach(() => {
  factors = []
  fakeSql = makeFakeSql((q) => {
    if (q.includes('FROM emission_factors')) return factors
    return []
  })
})

async function compute(body: unknown) {
  const { default: handler } = await import('../../../api/calculators/compute')
  const res = mockRes()
  await handler(mockReq({ method: 'POST', body }), res)
  return res
}

const noLookup: Scope3ComputeContext = {
  lookupEF: async () => {
    throw new Error('not used')
  },
}

describe('POST /api/calculators/compute', () => {
  it('matches the calculator page for business travel and commuting', async () => {
    const travel = { mode: 'flight_long_haul', pax_km: 12000 }
    const res = await compute({ calculatorId: 'scope3_cat06', methodId: 'distance_based', inputs: travel })
    expect(res.statusCode).toBe(200)
    const page = await cat06.methods.find((m) => m.id === 'distance_based')!.compute(travel, noLookup)
    expect(res.body).toEqual(page)

    const commute = { mode: 'car_petrol', avg_one_way_km: 15, fte: 40, workdays: 220 }
    const res2 = await compute({ calculatorId: 'scope3_cat07', methodId: 'distance_based', inputs: commute })
    expect(res2.body).toEqual(await cat07.methods.find((m) => m.id === 'distance_based')!.compute(commute, noLookup))
  })

  it('uses the organisation library factor for average-data purchased goods', async () => {
    factors = [
      {
        scope: 3,
        category: 'Cat 1 - Purchased goods',
        fuel_or_activity: 'steel',
        region: 'GLOBAL',
        unit: 'kgCO2e/kg',
        co2e_per_unit: '1.85',
        source: 'worldsteel',
        source_version: '2024',
        valid_from: '2024-01-01',
        notes: null,
      },
    ]
    const res = await compute({
      calculatorId: 'scope3_cat01',
      methodId: 'activity_based',
      inputs: { quantity: 10, material: 'steel' },
    })
    expect(res.statusCode).toBe(200)
    expect(res.body).toMatchObject({ co2e_tonnes: 18.5, ef_used: { co2e_per_unit: 1.85, source: 'worldsteel' } })
    const lookup = fakeSql.calls.find((c) => c.q.includes('FROM emission_factors'))!
    expect(lookup.values).toContain('org-a')

    const page = await cat01.methods
      .find((m) => m.id === 'activity_based')!
      .compute({ quantity: 10, material: 'steel' }, { lookupEF: async () => ({ scope: 3, co2e_per_unit: 1.85 }) })
    expect(page.co2e_tonnes).toBe(18.5)
  })

  it('refuses to compute without a library factor (422, no placeholder)', async () => {
    const res = await compute({
      calculatorId: 'scope3_cat01',
      methodId: 'activity_based',
      inputs: { quantity: 10, material: 'glass' },
    })
    expect(res.statusCode).toBe(422)
    expect(res.body).toMatchObject({ code: 'emission_factor_unavailable' })
  })

  it('501 for categories computed only on the calculator page; 400 for unknown ids', async () => {
    const res = await compute({ calculatorId: 'scope3_cat02', methodId: 'spend_based', inputs: {} })
    expect(res.statusCode).toBe(501)
    expect(res.body).toMatchObject({ code: 'calculator_not_server_computable', calculatorId: 'scope3_cat02' })

    const bad = await compute({ calculatorId: 'scope3_cat06', methodId: 'teleport', inputs: {} })
    expect(bad.statusCode).toBe(400)
    expect(bad.body).toMatchObject({ code: 'unknown_calculator_method' })
    expect((await compute({ calculatorId: '__proto__', methodId: 'toString', inputs: {} })).statusCode).toBe(400)
  })
})
