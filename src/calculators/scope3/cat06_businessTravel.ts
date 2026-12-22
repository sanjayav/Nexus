import type { Scope3Calculator } from './types'
import { TRAVEL_EF, HOTEL_EF, cat06Methods } from '../../../shared/calc/scope3'

export const cat06: Scope3Calculator = {
  id: 'scope3_cat06',
  category: 6,
  name: 'Business Travel',
  shortName: 'Cat 6 Business Travel',
  description:
    'Transportation of employees for business-related activities in vehicles not owned/operated by the reporting company.',
  methods: [
    {
      id: 'distance_based',
      name: 'Distance-based (mode × pax-km)',
      priority: 1,
      inputs: [
        { key: 'mode', label: 'Travel mode', type: 'select', options: Object.keys(TRAVEL_EF), required: true },
        { key: 'pax_km', label: 'Passenger-km', unit: 'pkm', type: 'number', required: true },
      ],
      compute: cat06Methods.distance_based,
    },
    {
      id: 'hotel_nights',
      name: 'Hotel nights',
      priority: 2,
      inputs: [
        { key: 'nights', label: 'Room-nights', type: 'number', required: true },
        { key: 'region', label: 'Region', type: 'select', options: Object.keys(HOTEL_EF), default: 'GLOBAL' },
      ],
      compute: cat06Methods.hotel_nights,
    },
    {
      id: 'spend_based',
      name: 'Spend-based',
      priority: 3,
      inputs: [{ key: 'spend', label: 'Travel spend', unit: 'USD', type: 'number', required: true }],
      compute: cat06Methods.spend_based,
    },
  ],
}
