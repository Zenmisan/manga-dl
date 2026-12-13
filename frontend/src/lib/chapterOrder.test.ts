import { describe, expect, test } from 'bun:test'
import { sortChaptersForDownload } from './chapterOrder'

type C = { id: string; number: number }
const ch = (id: string, number: number): C => ({ id, number })
const ids = (list: C[]) => list.map((c) => c.id)

describe('sortChaptersForDownload', () => {
  test('newest-first source list queues ascending', () => {
    const src = [ch('c3', 3), ch('c2', 2), ch('c1', 1)]
    expect(ids(sortChaptersForDownload(src))).toEqual(['c1', 'c2', 'c3'])
  })

  test('shuffled numbered list queues ascending', () => {
    const src = [ch('c2', 2), ch('c5', 5), ch('c1', 1), ch('c4', 4), ch('c3', 3)]
    expect(ids(sortChaptersForDownload(src))).toEqual(['c1', 'c2', 'c3', 'c4', 'c5'])
  })

  test('handles chapter 0 and decimals', () => {
    const src = [ch('c11', 11), ch('c10.5', 10.5), ch('c10', 10), ch('c0', 0)]
    expect(ids(sortChaptersForDownload(src))).toEqual(['c0', 'c10', 'c10.5', 'c11'])
  })

  test('unnumbered extras stay right after the chapter they followed', () => {
    // newest-first: 3, extra (between 2 and 3), 2, 1
    const src = [ch('c3', 3), ch('extra', NaN), ch('c2', 2), ch('c1', 1)]
    expect(ids(sortChaptersForDownload(src))).toEqual(['c1', 'c2', 'extra', 'c3'])
  })

  test('leading unnumbered prologue stays first', () => {
    const src = [ch('c2', 2), ch('c1', 1), ch('prologue', NaN)]
    expect(ids(sortChaptersForDownload(src))).toEqual(['prologue', 'c1', 'c2'])
  })

  test('mixed out-of-order numbers with unnumbered remain consistent', () => {
    // source order (newest-first) where numbers are not monotonic
    const src = [ch('c1', 1), ch('special', NaN), ch('c0.5', 0.5), ch('c3', 3)]
    // reversed: c3, c0.5, special(anchored to 0.5), c1
    expect(ids(sortChaptersForDownload(src))).toEqual(['c0.5', 'special', 'c1', 'c3'])
  })

  test('duplicate numbers keep reversed source order', () => {
    const src = [ch('c2-b', 2), ch('c2-a', 2), ch('c1', 1)]
    expect(ids(sortChaptersForDownload(src))).toEqual(['c1', 'c2-a', 'c2-b'])
  })

  test('all unnumbered falls back to reversed source order', () => {
    const src = [ch('z', NaN), ch('y', NaN), ch('x', NaN)]
    expect(ids(sortChaptersForDownload(src))).toEqual(['x', 'y', 'z'])
  })

  test('does not mutate the input and handles empty lists', () => {
    const src = [ch('c2', 2), ch('c1', 1)]
    const copy = [...src]
    sortChaptersForDownload(src)
    expect(src).toEqual(copy)
    expect(sortChaptersForDownload([])).toEqual([])
  })
})
