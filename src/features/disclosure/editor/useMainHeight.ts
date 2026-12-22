import { useEffect, useState } from 'react'

/**
 * Height of the shell's scroll area (#main-content), tracked live. The editor
 * fills it edge to edge, so app-wide banners above the top bar never push it
 * past the fold.
 */
export function useMainHeight(): number | null {
  const [height, setHeight] = useState<number | null>(
    () => document.getElementById('main-content')?.clientHeight ?? null,
  )
  useEffect(() => {
    const main = document.getElementById('main-content')
    if (!main) return
    const update = () => setHeight(main.clientHeight)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(main)
    window.addEventListener('resize', update)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])
  return height
}
