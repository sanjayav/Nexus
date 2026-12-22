import { routeTitleFor } from '../../app/shell/navigation'

describe('route titles', () => {
  it('names the auditor view, not its parent the publish centre', () => {
    expect(routeTitleFor('/reports/auditor')).toEqual({
      title: 'shell.routes.assuranceReview',
      section: 'shell.nav.groups.reports',
    })
    expect(routeTitleFor('/reports')?.title).toBe('shell.nav.items.activeReports')
  })

  it('falls back to the longest matching parent', () => {
    expect(routeTitleFor('/reports/ixbrl/abc')?.title).toBe('shell.routes.ixbrlPreview')
  })
})
