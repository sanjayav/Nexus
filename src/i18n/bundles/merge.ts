type Dict = Record<string, unknown>

/**
 * One language's dictionary: the root file plus every per-area file under
 * the key `<area>` (e.g. `locales/zh/mytasks.json` → `t('mytasks.title')`).
 */
export function mergeAreas(base: Dict, areas: Record<string, { default: Dict }>): Dict {
  const out: Dict = { ...base }
  for (const [path, mod] of Object.entries(areas)) {
    const m = /\/([^/]+)\.json$/.exec(path)
    if (m) out[m[1]] = mod.default
  }
  return out
}
