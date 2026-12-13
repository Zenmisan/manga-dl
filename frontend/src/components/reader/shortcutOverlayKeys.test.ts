import { describe, expect, mock, test } from 'bun:test'
import { handleShortcutOverlayKeydown } from './shortcutOverlayKeys'

const fakeEvent = (key: string) => ({
  key,
  preventDefault: mock(() => {}),
  stopPropagation: mock(() => {}),
})

describe('handleShortcutOverlayKeydown', () => {
  test('Escape dismisses and stops the event reaching the reader', () => {
    const e = fakeEvent('Escape')
    const onDismiss = mock(() => {})
    expect(handleShortcutOverlayKeydown(e, onDismiss)).toBe(true)
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(e.preventDefault).toHaveBeenCalledTimes(1)
    expect(e.stopPropagation).toHaveBeenCalledTimes(1)
  })

  test('other keys are left alone', () => {
    for (const key of ['ArrowRight', 'ArrowLeft', ' ', '?', 'Enter']) {
      const e = fakeEvent(key)
      const onDismiss = mock(() => {})
      expect(handleShortcutOverlayKeydown(e, onDismiss)).toBe(false)
      expect(onDismiss).not.toHaveBeenCalled()
      expect(e.preventDefault).not.toHaveBeenCalled()
      expect(e.stopPropagation).not.toHaveBeenCalled()
    }
  })
})
