import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { acquireScrollLock, getActiveScrollLockCount } from './scrollLock'

function createMockDocument() {
  const html = { style: { overflow: '', overscrollBehavior: '' } }
  const body = { style: { overflow: 'auto', overscrollBehavior: 'auto' } }
  return { documentElement: html, body }
}

describe('scrollLock', () => {
  const originalDocument = globalThis.document

  beforeEach(() => {
    ;(globalThis as unknown as { document: unknown }).document = createMockDocument()
  })

  afterEach(() => {
    ;(globalThis as unknown as { document: unknown }).document = originalDocument
  })

  it('locks html and body overflow and restores previous styles on release', () => {
    const release = acquireScrollLock()
    expect(getActiveScrollLockCount()).toBe(1)
    expect(document.documentElement.style.overflow).toBe('hidden')
    expect(document.body.style.overflow).toBe('hidden')
    expect(document.documentElement.style.overscrollBehavior).toBe('none')
    expect(document.body.style.overscrollBehavior).toBe('none')

    release()
    expect(getActiveScrollLockCount()).toBe(0)
    expect(document.documentElement.style.overflow).toBe('')
    expect(document.body.style.overflow).toBe('auto')
    expect(document.documentElement.style.overscrollBehavior).toBe('')
    expect(document.body.style.overscrollBehavior).toBe('auto')
  })

  it('keeps lock active across overlapping acquires until all are released', () => {
    const releaseA = acquireScrollLock()
    const releaseB = acquireScrollLock()
    expect(getActiveScrollLockCount()).toBe(2)

    releaseA()
    expect(getActiveScrollLockCount()).toBe(1)
    expect(document.body.style.overflow).toBe('hidden')

    // Idempotent duplicate release must not decrement twice
    releaseA()
    expect(getActiveScrollLockCount()).toBe(1)
    expect(document.body.style.overflow).toBe('hidden')

    releaseB()
    expect(getActiveScrollLockCount()).toBe(0)
    expect(document.body.style.overflow).toBe('auto')
  })
})
