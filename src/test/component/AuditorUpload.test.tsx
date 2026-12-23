/**
 * /assure/:token — validation (signer, PDF type and size), submitting with a
 * PDF, server errors, and an inactive link.
 */
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import AuditorUpload from '../../features/assurance/AuditorUpload'

let lastBody: Record<string, unknown> | null = null
let targetBody: Record<string, unknown> | null = null
let put: { contentType: string | null } | null = null
type Target =
  | { mode: 'inline'; max_bytes: number }
  | {
      mode: 'direct'
      upload_id: string
      upload_url: string
      content_type: 'application/pdf'
      expires_in: number
      max_bytes: number
    }
const INLINE: Target = { mode: 'inline', max_bytes: 10 * 1024 * 1024 }
const UPLOAD_ID = '6f1c2d4e-8a9b-4c3d-9e2f-1a2b3c4d5e6f'
const DIRECT: Target = {
  mode: 'direct',
  upload_id: UPLOAD_ID,
  upload_url: 'https://storage.example.com/upload/sign/report-artifacts/x.pdf?token=t',
  content_type: 'application/pdf',
  expires_in: 600,
  max_bytes: 10 * 1024 * 1024,
}
/** POST /api/org: the upload-target step answers `target`; the submit step answers `handler()`. */
function mockSubmit(handler: () => Response, target: Target = INLINE) {
  server.use(
    http.post('/api/org', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      if (body.action === 'assurance-statement-upload-url') {
        targetBody = body
        return HttpResponse.json(target)
      }
      lastBody = body
      return handler()
    }),
    http.put('https://storage.example.com/upload/sign/report-artifacts/x.pdf', ({ request }) => {
      // (jsdom's File is not a body Node's fetch can stream, so only the headers are checked here.)
      put = { contentType: request.headers.get('content-type') }
      return HttpResponse.json({ Key: 'report-artifacts/x.pdf' })
    }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/assure/tok-123']}>
      <TestProviders>
        <Routes>
          <Route path="/assure/:token" element={<AuditorUpload />} />
        </Routes>
      </TestProviders>
    </MemoryRouter>,
  )
}

const pdf = (bytes = 64, name = 'statement.pdf', type = 'application/pdf') =>
  new File([new Uint8Array(bytes).fill(37)], name, { type })

beforeEach(() => {
  lastBody = null
  targetBody = null
  put = null
})

describe('<AuditorUpload />', () => {
  it('asks for the signing auditor before submitting', async () => {
    mockSubmit(() => HttpResponse.json({ ok: true }))
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Submit statement' }))
    expect(await screen.findByText('Enter the name of the signing auditor.')).toBeInTheDocument()
    expect(lastBody).toBeNull()
  })

  it('refuses a non-PDF and an oversized file', async () => {
    renderPage()
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    await userEvent.upload(input, pdf(10, 'notes.txt', 'text/plain'), { applyAccept: false })
    expect(await screen.findByText('Statement must be a PDF.')).toBeInTheDocument()
    await userEvent.upload(input, pdf(10 * 1024 * 1024 + 1))
    expect(await screen.findByText(/larger than 10 MB/)).toBeInTheDocument()
    await userEvent.upload(input, pdf(0))
    expect(await screen.findByText('This file is empty. Choose the signed statement PDF.')).toBeInTheDocument()
  })

  it('submits the statement with the PDF and shows the receipt', async () => {
    mockSubmit(() => HttpResponse.json({ ok: true }))
    renderPage()
    await userEvent.type(screen.getByRole('textbox', { name: /Signing auditor name/ }), 'Chen Li')
    await userEvent.type(screen.getByRole('textbox', { name: 'Firm' }), 'Example Assurance LLP')
    await userEvent.click(screen.getByRole('radio', { name: 'Reasonable assurance' }))
    await userEvent.upload(document.querySelector('input[type="file"]') as HTMLInputElement, pdf())
    expect(await screen.findByText('statement.pdf')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Submit statement' }))
    expect(await screen.findByRole('heading', { name: 'Statement received' })).toBeInTheDocument()
    expect(lastBody).toMatchObject({
      action: 'submit-assurance-statement',
      upload_token: 'tok-123',
      signed_by: 'Chen Li',
      auditor_firm: 'Example Assurance LLP',
      opinion_type: 'reasonable',
    })
    // No object storage on this deployment: the PDF goes inline, never with an upload id.
    expect(targetBody).toMatchObject({
      action: 'assurance-statement-upload-url',
      upload_token: 'tok-123',
      file_size: 64,
    })
    expect(typeof lastBody?.statement_pdf_b64).toBe('string')
    expect(lastBody).not.toHaveProperty('statement_upload_id')
  })

  it('uploads straight to storage when the server issues a direct target', async () => {
    mockSubmit(() => HttpResponse.json({ ok: true }), DIRECT)
    renderPage()
    await userEvent.type(screen.getByRole('textbox', { name: /Signing auditor name/ }), 'Chen Li')
    await userEvent.upload(document.querySelector('input[type="file"]') as HTMLInputElement, pdf(128))
    await userEvent.click(screen.getByRole('button', { name: 'Submit statement' }))
    expect(await screen.findByRole('heading', { name: 'Statement received' })).toBeInTheDocument()
    expect(put).toEqual({ contentType: 'application/pdf' })
    expect(lastBody).toMatchObject({ action: 'submit-assurance-statement', statement_upload_id: UPLOAD_ID })
    expect(lastBody).not.toHaveProperty('statement_pdf_b64')
  })

  it('submits without a file in one step', async () => {
    mockSubmit(() => HttpResponse.json({ ok: true }))
    renderPage()
    await userEvent.type(screen.getByRole('textbox', { name: /Signing auditor name/ }), 'Chen Li')
    await userEvent.click(screen.getByRole('button', { name: 'Submit statement' }))
    expect(await screen.findByRole('heading', { name: 'Statement received' })).toBeInTheDocument()
    expect(targetBody).toBeNull()
    expect(lastBody).not.toHaveProperty('statement_pdf_b64')
    expect(lastBody).not.toHaveProperty('statement_upload_id')
  })

  it('shows the server refusal of an uploaded object', async () => {
    mockSubmit(
      () => HttpResponse.json({ error: 'The uploaded file is not a PDF.', code: 'invalid_pdf' }, { status: 415 }),
      DIRECT,
    )
    renderPage()
    await userEvent.type(screen.getByRole('textbox', { name: /Signing auditor name/ }), 'Chen Li')
    await userEvent.upload(document.querySelector('input[type="file"]') as HTMLInputElement, pdf())
    await userEvent.click(screen.getByRole('button', { name: 'Submit statement' }))
    expect(await screen.findByText('The uploaded file is not a PDF.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit statement' })).toBeEnabled()
  })

  it('shows a server error and keeps the form', async () => {
    mockSubmit(() =>
      HttpResponse.json({ error: 'The statement must be a PDF file.', code: 'invalid_pdf' }, { status: 415 }),
    )
    renderPage()
    await userEvent.type(screen.getByRole('textbox', { name: /Signing auditor name/ }), 'Chen Li')
    await userEvent.click(screen.getByRole('button', { name: 'Submit statement' }))
    expect(await screen.findByText('Submission failed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit statement' })).toBeEnabled()
  })

  it('explains an inactive link', async () => {
    mockSubmit(() => HttpResponse.json({ error: 'Invalid link', code: 'assurance_token_invalid' }, { status: 404 }))
    renderPage()
    await userEvent.type(screen.getByRole('textbox', { name: /Signing auditor name/ }), 'Chen Li')
    await userEvent.click(screen.getByRole('button', { name: 'Submit statement' }))
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'This upload link is no longer active' })).toBeInTheDocument(),
    )
  })
})
