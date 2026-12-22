import { ReactNode, useLayoutEffect } from 'react'
import { motion } from 'framer-motion'
import { useLocation } from 'react-router-dom'
import { pageVariants } from '../../ui/motion'

/**
 * PageTransition — one quiet entrance per navigation: opacity 0→1, y 6→0
 * over 220 ms (ease-out). No exit and no `mode="wait"`, so the next page
 * starts immediately. PageHeader owns the in-page stagger; this only lifts
 * the page. On a new pathname the main panel scrolls back to the top
 * (query-string changes such as tab or filter state keep the scroll).
 */
export default function PageTransition({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()

  useLayoutEffect(() => {
    const main = document.getElementById('main-content')
    if (main && main.scrollTop > 0) main.scrollTop = 0
  }, [pathname])

  return (
    <motion.div key={pathname} variants={pageVariants} initial="initial" animate="enter">
      {children}
    </motion.div>
  )
}
