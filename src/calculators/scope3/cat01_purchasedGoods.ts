import type { Scope3Calculator } from './types'
import { EEIO_SECTOR_OPTIONS, REGION_OPTIONS } from './constants'
import { CAT01_MATERIALS, cat01Methods } from '../../../shared/calc/scope3'

export const cat01: Scope3Calculator = {
  id: 'scope3_cat01',
  category: 1,
  name: 'Purchased Goods & Services',
  shortName: 'Cat 1 Purchased Goods',
  description: 'Upstream emissions from production of goods and services purchased by the reporting company.',
  methods: [
    {
      id: 'supplier_specific',
      name: 'Supplier-specific',
      priority: 1,
      inputs: [
        { key: 'supplier_emissions', label: 'Supplier-reported tCO2e', unit: 'tCO2e', type: 'number', required: true },
      ],
      compute: cat01Methods.supplier_specific,
    },
    {
      id: 'activity_based',
      name: 'Average-data (mass × EF)',
      priority: 2,
      inputs: [
        { key: 'quantity', label: 'Quantity purchased', unit: 't', type: 'number', required: true },
        { key: 'material', label: 'Material type', type: 'select', options: CAT01_MATERIALS, required: true },
        { key: 'region', label: 'Region', type: 'select', options: REGION_OPTIONS, default: 'GLOBAL' },
      ],
      compute: (inputs, ctx) => cat01Methods.activity_based(inputs, ctx.lookupEF),
    },
    {
      id: 'spend_based',
      name: 'Spend-based',
      priority: 3,
      inputs: [
        { key: 'spend', label: 'Spend', unit: 'USD', type: 'number', required: true },
        { key: 'sector', label: 'Industry sector', type: 'select', options: EEIO_SECTOR_OPTIONS, required: true },
      ],
      compute: cat01Methods.spend_based,
    },
  ],
}
