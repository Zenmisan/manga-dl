const DAY_MS = 86400000

/** Human label for a chapter's publish date, relative to `now`. */
export function dateBucket(iso: string | null, now: number = Date.now()): string {
  if (!iso) return 'Earlier'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return 'Earlier'
  const days = Math.floor((now - d.getTime()) / DAY_MS)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return d.toLocaleDateString('en', { month: 'short', day: 'numeric' })
}

function timeOf(iso: string | null): number {
  if (!iso) return -Infinity
  const t = new Date(iso).getTime()
  return isNaN(t) ? -Infinity : t
}

/**
 * Group items into date buckets, newest bucket first. Buckets are ordered by
 * the newest item they contain (not by label text), and undated items go last.
 */
export function groupByDateBucket<T extends { published_at: string | null }>(
  items: readonly T[],
  now: number = Date.now(),
): [string, T[]][] {
  const map = new Map<string, { newest: number; list: T[] }>()
  for (const item of items) {
    const label = dateBucket(item.published_at, now)
    const entry = map.get(label) ?? { newest: -Infinity, list: [] }
    entry.list.push(item)
    entry.newest = Math.max(entry.newest, timeOf(item.published_at))
    map.set(label, entry)
  }
  return [...map.entries()]
    .sort(([, a], [, b]) => b.newest - a.newest)
    .map(([label, { list }]) => [label, list])
}
