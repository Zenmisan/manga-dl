/**
 * Back/Escape behaviour for the manga reader: an open panel is closed first,
 * and the reader is only exited when nothing is open. Used for the Escape key,
 * the Android hardware back button and the gamepad back button.
 */
export function handleReaderBack(
  openPanels: Record<string, boolean>,
  closeAll: () => void,
  exit: () => void,
): 'closed' | 'exit' {
  if (Object.values(openPanels).some(Boolean)) {
    closeAll()
    return 'closed'
  }
  exit()
  return 'exit'
}
