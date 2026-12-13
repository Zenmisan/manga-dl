import { describe, expect, test } from 'bun:test'
import { formatChapterLabel } from './chapterLabel'

describe('formatChapterLabel', () => {
  test('prefers a real chapter title', () => {
    expect(formatChapterLabel('Chapter 2 - The Sword Speaks', 'ch-2')).toBe('Chapter 2 - The Sword Speaks')
  })

  test('formats raw slugs', () => {
    expect(formatChapterLabel(null, 'ch-1')).toBe('Chapter 1')
    expect(formatChapterLabel(undefined, 'chapter-55')).toBe('Chapter 55')
    expect(formatChapterLabel('', 'chapter-10.5')).toBe('Chapter 10.5')
    expect(formatChapterLabel(null, 'manga-x/chapter-7')).toBe('Chapter 7')
    expect(formatChapterLabel(null, 'Solo Leveling Ch.12.cbz')).toBe('Solo Leveling Ch.12')
  })

  test('falls back gracefully', () => {
    expect(formatChapterLabel(null, undefined)).toBe('Chapter')
    expect(formatChapterLabel('   ', '')).toBe('Chapter')
    expect(formatChapterLabel(null, 'abc123xyz')).toBe('abc123xyz')
  })

  test('does not echo a title that is itself a slug', () => {
    expect(formatChapterLabel('ch-3', 'ch-3')).toBe('Chapter 3')
  })
})
