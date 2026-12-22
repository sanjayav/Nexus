import { render, screen } from '@testing-library/react'
import CnFilingFooter from '../../components/CnFilingFooter'

const ENV = { VITE_CN_ICP: '沪ICP备12345678号-1', VITE_CN_PSB: '沪公网安备 31010402001234号' }

describe('<CnFilingFooter />', () => {
  it('renders the ICP and 公安 filing numbers with the official links', () => {
    render(<CnFilingFooter env={ENV} market="cn" />)
    expect(screen.getByRole('link', { name: ENV.VITE_CN_ICP })).toHaveAttribute('href', 'https://beian.miit.gov.cn/')
    expect(screen.getByRole('link', { name: ENV.VITE_CN_PSB })).toHaveAttribute(
      'href',
      'https://beian.mps.gov.cn/#/query/webSearch?code=31010402001234',
    )
  })
  it('renders nothing without numbers — never a placeholder', () => {
    const { container } = render(<CnFilingFooter env={{}} market="cn" />)
    expect(container).toBeEmptyDOMElement()
  })
  it('stays hidden on pages that know their organisation is not a mainland one', () => {
    const { container } = render(<CnFilingFooter env={ENV} market="global" />)
    expect(container).toBeEmptyDOMElement()
  })
})
