export interface DedupableHistoryEntry {
  provider: string
  manga_id: string
  chapter_id: string
  manga_title: string
  chapter_title: string
  updated_at: string
}

const norm = (s: string | null | undefined) =>
  (s ?? '').toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim()

const time = (iso: string | null | undefined) => {
  const t = iso ? new Date(iso).getTime() : NaN
  return Number.isFinite(t) ? t : -Infinity
}

/**
 * One entry per chapter as the reader sees it: the same manga title + chapter
 * title from different sources or IDs (e.g. a local copy and the online source)
 * collapse to the most recently read one. Result is newest first.
 */
export function dedupeHistory<T extends DedupableHistoryEntry>(entries: readonly T[]): T[] {
  const best = new Map<string, T>()
  for (const entry of entries) {
    const key = `${norm(entry.manga_title)}\u0000${norm(entry.chapter_title)}`
    const current = best.get(key)
    if (!current || time(entry.updated_at) > time(current.updated_at)) best.set(key, entry)
  }
  return [...best.values()].sort((a, b) => time(b.updated_at) - time(a.updated_at))
}
