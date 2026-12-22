import type { Scope3Calculator } from './types'
import { COMMUTE_EF, cat07Methods } from '../../../shared/calc/scope3'

export const cat07: Scope3Calculator = {
  id: 'scope3_cat07',
  category: 7,
  name: 'Employee Commuting',
  shortName: 'Cat 7 Commuting',
  description: 'Transportation of employees between their homes and worksites.',
  methods: [
    {
      id: 'distance_based',
      name: 'Distance × FTE × workdays',
      priority: 1,
      inputs: [
        { key: 'mode', label: 'Commute mode', type: 'select', options: Object.keys(COMMUTE_EF), required: true },
        { key: 'avg_one_way_km', label: 'Avg one-way distance', unit: 'km', type: 'number', required: true },
        { key: 'fte', label: 'FTEs using this mode', type: 'number', required: true },
        { key: 'workdays', label: 'Working days / year', type: 'number', required: true, default: 220 },
      ],
      compute: cat07Methods.distance_based,
    },
    {
      id: 'survey_avg',
      name: 'Survey average (per-FTE EF)',
      priority: 2,
      inputs: [
        { key: 'fte', label: 'Total FTEs', type: 'number', required: true },
        {
          key: 'avg_ef_per_fte',
          label: 'Avg EF per FTE / year',
          unit: 'kgCO2e/FTE',
          type: 'number',
          required: true,
          default: 800,
        },
      ],
      compute: cat07Methods.survey_avg,
    },
  ],
}
