/**
 * PCAF fallback emission factors. The tables live with the PCAF math in
 * shared/calc/pcaf.ts (one copy for browser and server); re-exported here
 * for existing client imports.
 */
export {
  SECTOR_EMISSIONS_INTENSITY,
  SECTOR_OPTIONS,
  COMMERCIAL_BUILDING_INTENSITY,
  COMMERCIAL_BUILDING_OPTIONS,
  RESIDENTIAL_INTENSITY,
  RESIDENTIAL_COUNTRY_OPTIONS,
  VEHICLE_ANNUAL_EMISSIONS,
  VEHICLE_TYPE_OPTIONS,
  COUNTRY_EMISSIONS_PER_GDP,
  COUNTRY_OPTIONS,
  estimateEnterpriseValueFromOutstanding,
  DEFAULT_SCOPE_SPLIT,
} from '../../shared/calc/pcaf'
