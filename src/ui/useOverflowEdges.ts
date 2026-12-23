import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Which edges of a sideways-scrolling row are clipped, and a way to nudge it.
 * Pair with `OverflowChevron` (ui/OverflowHint), which documents the pattern.
 */
export function useOverflowEdges<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  const [edges, setEdges] = useState({ start: false, end: false })

  const measure = useCallback(() => {
    const el = ref.current
    if (!el) return
    const max = el.scrollWidth - el.clientWidth
    const next = { start: el.scrollLeft > 1, end: max - el.scrollLeft > 1 }
    setEdges((prev) => (prev.start === next.start && prev.end === next.end ? prev : next))
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    measure()
    // Bring the current item into view, so the selected tab is never the hidden one.
    const current = el.querySelector<HTMLElement>('[aria-selected="true"], [aria-current="page"]')
    if (current && el.scrollWidth > el.clientWidth) {
      el.scrollLeft = Math.max(0, current.offsetLeft - (el.clientWidth - current.offsetWidth) / 2)
      measure()
    }
    el.addEventListener('scroll', measure, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(el)
    for (const child of Array.from(el.children)) observer?.observe(child)
    return () => {
      el.removeEventListener('scroll', measure)
      observer?.disconnect()
    }
  }, [measure])

  const nudge = useCallback((direction: 1 | -1) => {
    const el = ref.current
    el?.scrollBy({ left: direction * Math.max(120, el.clientWidth * 0.6), behavior: 'smooth' })
  }, [])

  return { ref, start: edges.start, end: edges.end, nudge }
}
