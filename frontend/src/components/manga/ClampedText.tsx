import { useLayoutEffect, useRef, useState } from 'react'
import { cn } from '../../lib/utils'

interface Props {
  text: string
  className?: string
  /** Tailwind line-clamp class used while collapsed. */
  clampClass?: string
}

/**
 * Text clamped to a few lines with a "Read more" toggle that only appears when
 * the text is actually cut off (a toggle that changes nothing looks broken).
 */
export function ClampedText({ text, className, clampClass = 'line-clamp-4' }: Props) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || expanded) return
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1)
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [text, expanded])

  return (
    <>
      <p ref={ref} className={cn(className, !expanded && clampClass)}>
        {text}
      </p>
      {(overflows || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded(e => !e)}
          aria-expanded={expanded}
          className="mt-1.5 text-[11px] font-bold text-[var(--accent,#dc2626)] hover:opacity-80 transition-opacity"
        >
          {expanded ? 'Show less ▲' : 'Read more ▼'}
        </button>
      )}
    </>
  )
}
