interface SavedStyles {
  htmlOverflow: string
  bodyOverflow: string
  htmlOverscroll: string
  bodyOverscroll: string
}

let lockCount = 0
let savedStyles: SavedStyles | null = null

/**
 * Ref-counted document scroll lock so overlapping overlays (e.g. Reader Settings
 * sheet and Chapter dropdown) lock the background manga cleanly without clobbering
 * each other's saved styles.
 */
export function acquireScrollLock(): () => void {
  if (typeof document === 'undefined') {
    return () => {}
  }

  if (lockCount === 0) {
    const html = document.documentElement
    const body = document.body
    savedStyles = {
      htmlOverflow: html.style.overflow,
      bodyOverflow: body.style.overflow,
      htmlOverscroll: html.style.overscrollBehavior,
      bodyOverscroll: body.style.overscrollBehavior,
    }
    html.style.overflow = 'hidden'
    body.style.overflow = 'hidden'
    html.style.overscrollBehavior = 'none'
    body.style.overscrollBehavior = 'none'
  }

  lockCount += 1
  let released = false

  return () => {
    if (released) return
    released = true
    lockCount = Math.max(0, lockCount - 1)
    if (lockCount === 0 && savedStyles) {
      const html = document.documentElement
      const body = document.body
      html.style.overflow = savedStyles.htmlOverflow
      body.style.overflow = savedStyles.bodyOverflow
      html.style.overscrollBehavior = savedStyles.htmlOverscroll
      body.style.overscrollBehavior = savedStyles.bodyOverscroll
      savedStyles = null
    }
  }
}

export function getActiveScrollLockCount(): number {
  return lockCount
}
