import { useTranslation } from 'react-i18next'

/**
 * ICP 备案号 + 公安联网备案号 — required by MIIT / MPS at the bottom of every
 * public page of a site served in mainland China.
 *
 * The numbers belong to the deployment (the domain), so they come from the
 * build: VITE_CN_ICP (e.g. 沪ICP备XXXXXXXX号-1) and VITE_CN_PSB (e.g. 沪公网安备
 * 31010XXXXXXXXXX号). Nothing renders while a value is empty — never a
 * placeholder number. A page that knows its organisation is not a mainland
 * (cn) organisation passes `market="global"` and the footer stays hidden.
 */
function cnFiling(env: { VITE_CN_ICP?: string; VITE_CN_PSB?: string } = import.meta.env) {
  const icp = (env.VITE_CN_ICP ?? '').trim()
  const psb = (env.VITE_CN_PSB ?? '').trim()
  const psbCode = psb.replace(/\D/g, '')
  return { icp, psb, psbCode }
}

export default function CnFilingFooter({
  market,
  className = '',
  env,
}: {
  market?: 'cn' | 'global' | null
  className?: string
  /** Test seam; defaults to the build env. */
  env?: { VITE_CN_ICP?: string; VITE_CN_PSB?: string }
}) {
  const { t } = useTranslation()
  if (market === 'global') return null
  const { icp, psb, psbCode } = cnFiling(env)
  if (!icp && !psb) return null
  return (
    <nav
      aria-label={t('components.cnFiling.aria')}
      className={`flex flex-wrap items-center gap-x-4 gap-y-1 type-caption ${className}`}
      data-testid="cn-filing"
    >
      {icp && (
        <a
          href="https://beian.miit.gov.cn/"
          target="_blank"
          rel="noopener noreferrer"
          className="hover:underline underline-offset-4"
          style={{ color: 'var(--text-tertiary)' }}
        >
          {icp}
        </a>
      )}
      {psb && (
        <a
          href={psbCode ? `https://beian.mps.gov.cn/#/query/webSearch?code=${psbCode}` : 'https://beian.mps.gov.cn/'}
          target="_blank"
          rel="noopener noreferrer"
          className="hover:underline underline-offset-4"
          style={{ color: 'var(--text-tertiary)' }}
        >
          {psb}
        </a>
      )}
    </nav>
  )
}
