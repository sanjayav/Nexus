/**
 * /reports/ixbrl (src/features/reports/IXBRLPreview): load, empty, error,
 * validation, fact filtering and the out-of-date marker against a mocked
 * /api/ixbrl/{preview,validate}.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import IXBRLPreview from '../../features/reports/IXBRLPreview'
import type { IxbrlPreviewResult, IxbrlValidationResult } from '../../features/reports/api'

const CONCEPTS: Array<[string, string, number | null]> = [
  ['esrs:GrossScope1GreenhouseGasEmissions', 'Gross Scope 1 GHG emissions', 18234.5],
  ['esrs:TotalEnergyConsumption', 'Total energy consumption', 482113],
  ['esrs:RemovalsAndCarbonCredits', 'GHG removals and carbon credits', null],
]

function preview(concepts = CONCEPTS): IxbrlPreviewResult {
  const facts = concepts
    .map(
      ([id, , v], i) =>
        `<ix:nonFraction id="f${i}" name="${id}" contextRef="c1" unitRef="u0" decimals="2">${v ?? '—'}</ix:nonFraction>`,
    )
    .join('')
  const xhtml =
    `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:ix="http://www.xbrl.org/2013/inlineXBRL" xmlns:xbrli="http://www.xbrl.org/2003/instance"><head><title>t</title></head><body>` +
    `<ix:header><ix:resources><xbrli:context id="c1"><xbrli:period><xbrli:startDate>2026-01-01</xbrli:startDate><xbrli:endDate>2026-12-31</xbrli:endDate></xbrli:period></xbrli:context>` +
    `<xbrli:unit id="u0"><xbrli:measure>nexus:tCO2e</xbrli:measure></xbrli:unit></ix:resources></ix:header><p>${facts}</p></body></html>`
  return {
    xhtml,
    concepts: concepts.length,
    contexts: 1,
    units: 1,
    warnings: [],
    coverage: concepts.map(([id, label, v]) => ({ conceptId: id, label, framework: 'csrd-e1', mapped: v != null })),
  }
}

const FAILED: IxbrlValidationResult = {
  valid: false,
  errors: [{ line: 12, message: 'Fact f2 has a non-numeric body.' }],
  warnings: [],
  stats: { facts: 3, contexts: 1, units: 1, unknownConcepts: 0 },
}

function mock(result: IxbrlPreviewResult | 'error') {
  const calls = { preview: 0, validate: 0 }
  server.use(
    http.get('/api/ixbrl/preview', () => {
      calls.preview++
      return result === 'error'
        ? HttpResponse.json({ error: 'boom', code: 'server_error' }, { status: 500 })
        : HttpResponse.json(result)
    }),
    http.post('/api/ixbrl/validate', () => {
      calls.validate++
      return HttpResponse.json(FAILED)
    }),
  )
  return calls
}

const renderPage = (path = '/reports/ixbrl?year=2026') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <TestProviders>
        <IXBRLPreview />
      </TestProviders>
    </MemoryRouter>,
  )

describe('IXBRLPreview', () => {
  it('generates on load and shows coverage and the tagged facts', async () => {
    mock(preview())
    renderPage()
    expect(await screen.findByText('2 of 3 required concepts carry a tagged value')).toBeInTheDocument()
    expect(screen.getByText('Not validated yet')).toBeInTheDocument()
    const table = screen.getByRole('table')
    expect(within(table).getByText('Gross Scope 1 GHG emissions')).toBeInTheDocument()
    expect(within(table).getByText('No value')).toBeInTheDocument()
  })

  it('shows the empty state when nothing is tagged for the year', async () => {
    mock({ ...preview([]), concepts: 0 })
    renderPage()
    expect(await screen.findByText('No facts for FY2026')).toBeInTheDocument()
  })

  it('shows an error with retry when generation fails', async () => {
    mock('error')
    renderPage()
    expect(await screen.findByText(/document couldn.t be generated/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again|retry/i })).toBeInTheDocument()
  })

  it('validates and makes a failure unmistakable', async () => {
    const calls = mock(preview())
    renderPage()
    await screen.findByText('Not validated yet')
    await userEvent.click(screen.getByRole('button', { name: 'Validate' }))
    expect(await screen.findByText('1 error blocks filing')).toBeInTheDocument()
    expect(calls.validate).toBe(1)
    expect(screen.getByText('Fact f2 has a non-numeric body.')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Validation/ })).toHaveAttribute('aria-selected', 'true')
  })

  it('filters facts by tag state and search', async () => {
    mock(preview())
    renderPage()
    const table = await screen.findByRole('table')
    await userEvent.click(screen.getByRole('radio', { name: /No value/ }))
    expect(within(table).queryByText('Gross Scope 1 GHG emissions')).not.toBeInTheDocument()
    expect(within(table).getByText('GHG removals and carbon credits')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: /All/ }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Search concepts' }), 'energy')
    expect(within(screen.getByRole('table')).getByText('Total energy consumption')).toBeInTheDocument()
    expect(within(screen.getByRole('table')).queryByText('Gross Scope 1 GHG emissions')).not.toBeInTheDocument()
  })

  it('marks the document out of date when the parameters change, and regenerates', async () => {
    const calls = mock(preview())
    renderPage()
    await screen.findByText('Not validated yet')
    const year = screen.getByRole('spinbutton', { name: 'Reporting year' })
    await userEvent.clear(year)
    await userEvent.type(year, '2025')
    expect(screen.getByText('Out of date')).toBeInTheDocument()
    // Both the header action and the filter bar's submit regenerate.
    await userEvent.click(screen.getAllByRole('button', { name: 'Regenerate' })[0])
    await waitFor(() => expect(calls.preview).toBe(2))
  })
})
