import { describe, expect, test } from 'bun:test'
import { dateBucket, groupByDateBucket } from './notificationBuckets'

const NOW = new Date('2026-12-13T12:00:00Z').getTime()
const daysAgo = (d: number) => new Date(NOW - d * 86400000).toISOString()

describe('dateBucket', () => {
  test('labels recent days and falls back for bad input', () => {
    expect(dateBucket(daysAgo(0), NOW)).toBe('Today')
    expect(dateBucket(daysAgo(1), NOW)).toBe('Yesterday')
    expect(dateBucket(daysAgo(3), NOW)).toBe('3 days ago')
    expect(dateBucket(null, NOW)).toBe('Earlier')
    expect(dateBucket('not a date', NOW)).toBe('Earlier')
  })
})

describe('groupByDateBucket', () => {
  test('orders buckets newest first, not alphabetically', () => {
    const items = [
      { id: 'aug', published_at: '2026-08-20T00:00:00Z' },
      { id: 'dec9', published_at: '2026-12-01T00:00:00Z' },
      { id: 'today', published_at: daysAgo(0) },
      { id: 'nodate', published_at: null },
      { id: 'd3', published_at: daysAgo(3) },
      { id: 'yest', published_at: daysAgo(1) },
      { id: 'nov30', published_at: '2026-11-30T00:00:00Z' },
      { id: 'd5', published_at: daysAgo(5) },
    ]
    const order = groupByDateBucket(items, NOW).map(([, list]) => list.map(i => i.id).join(','))
    expect(order).toEqual(['today', 'yest', 'd3', 'd5', 'dec9', 'nov30', 'aug', 'nodate'])
  })

  test('keeps items of one bucket together', () => {
    const items = [
      { id: 'a', published_at: daysAgo(0) },
      { id: 'b', published_at: daysAgo(2) },
      { id: 'c', published_at: daysAgo(0) },
    ]
    const groups = groupByDateBucket(items, NOW)
    expect(groups[0][0]).toBe('Today')
    expect(groups[0][1].map(i => i.id)).toEqual(['a', 'c'])
    expect(groups[1][0]).toBe('2 days ago')
  })
})
