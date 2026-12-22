// Shared Scope 3 constants and helpers. Kept in a leaf module (no imports from
// ./index) so category modules can read them at module-evaluation time without
// creating an import cycle with the registry in ./index. The values live in
// shared/calc/scope3.ts, which the server's /api/calculators/compute uses too.

export {
  EEIO_FACTORS,
  EEIO_SECTOR_OPTIONS,
  REGION_OPTIONS,
  ILLUSTRATIVE_NOTE,
  toNum,
} from '../../../shared/calc/scope3'
