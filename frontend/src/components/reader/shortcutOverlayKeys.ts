type OverlayKeyEvent = Pick<KeyboardEvent, 'key' | 'preventDefault' | 'stopPropagation'>

/**
 * Keydown handler for the Reading Controls overlay. Register it on `window` in the
 * capture phase: stopping Escape there keeps it from reaching the reader's own
 * window-level keybindings, where Escape means "exit the reader".
 * Returns true when the event was handled.
 */
export function handleShortcutOverlayKeydown(e: OverlayKeyEvent, onDismiss: () => void): boolean {
  if (e.key !== 'Escape') return false
  e.preventDefault()
  e.stopPropagation()
  onDismiss()
  return true
}
