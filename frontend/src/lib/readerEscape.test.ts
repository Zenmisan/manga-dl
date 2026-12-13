import { describe, expect, mock, test } from 'bun:test'
import { handleReaderBack } from './readerEscape'

describe('handleReaderBack', () => {
  test('exits when no panel is open', () => {
    const exit = mock(() => {})
    const closeAll = mock(() => {})
    expect(handleReaderBack({ settings: false, comments: false }, closeAll, exit)).toBe('exit')
    expect(exit).toHaveBeenCalledTimes(1)
    expect(closeAll).not.toHaveBeenCalled()
  })

  test('closes panels instead of exiting when any panel is open', () => {
    for (const panels of [{ settings: true, comments: false }, { settings: false, comments: true }, { settings: true, comments: true }]) {
      const exit = mock(() => {})
      const closeAll = mock(() => {})
      expect(handleReaderBack(panels, closeAll, exit)).toBe('closed')
      expect(closeAll).toHaveBeenCalledTimes(1)
      expect(exit).not.toHaveBeenCalled()
    }
  })
})
