import { describe, expect, test } from 'bun:test'
import { dedupeHistory } from './historyDedupe'

const e = (provider: string, manga_id: string, manga_title: string, chapter_title: string, updated_at: string) =>
  ({ provider, manga_id, chapter_id: chapter_title, manga_title, chapter_title, updated_at })

describe('dedupeHistory', () => {
  test('same title and chapter from different sources collapse to the newest', () => {
    const out = dedupeHistory([
      e('local', 'x', "The Novel's Extra", 'Chapter 166', '2026-11-06T10:00:00Z'),
      e('asurascans', 'y', "The Novel's Extra", 'Chapter 166', '2026-11-06T10:05:00Z'),
    ])
    expect(out).toHaveLength(1)
    expect(out[0].provider).toBe('asurascans')
  })

  test('matching ignores case, curly apostrophes and extra spaces', () => {
    const out = dedupeHistory([
      e('a', '1', 'The Novel’s  Extra', 'chapter 1', '2026-11-01T00:00:00Z'),
      e('b', '2', "the novel's extra", 'Chapter 1 ', '2026-11-02T00:00:00Z'),
    ])
    expect(out).toHaveLength(1)
    expect(out[0].provider).toBe('b')
  })

  test('different chapters are kept, newest first', () => {
    const out = dedupeHistory([
      e('a', '1', 'Solo', 'Chapter 1', '2026-11-01T00:00:00Z'),
      e('a', '1', 'Solo', 'Chapter 2', '2026-11-03T00:00:00Z'),
      e('a', '1', 'Other', 'Chapter 1', '2026-11-02T00:00:00Z'),
    ])
    expect(out.map(x => `${x.manga_title}/${x.chapter_title}`)).toEqual(['Solo/Chapter 2', 'Other/Chapter 1', 'Solo/Chapter 1'])
  })

  test('entries without a date sort last and do not crash', () => {
    const out = dedupeHistory([
      { ...e('a', '1', 'Solo', 'Chapter 1', ''), updated_at: undefined as unknown as string },
      e('a', '1', 'Solo', 'Chapter 2', '2026-11-03T00:00:00Z'),
    ])
    expect(out[0].chapter_title).toBe('Chapter 2')
    expect(out).toHaveLength(2)
  })
})
