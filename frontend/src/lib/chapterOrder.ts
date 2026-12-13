/**
 * Order chapters for "Download All" so they queue from the earliest chapter upwards.
 *
 * Sources usually list chapters newest-first, so we start from the reversed list.
 * Numbered chapters sort ascending by number. Chapters without a finite number
 * (specials, extras, prologues) stay anchored right after the numbered chapter
 * they followed in the reversed list, or at the very start if none preceded them.
 * Ties keep reversed-source order, so the comparator is a strict total order.
 */
export function sortChaptersForDownload<T extends { number: number }>(chapters: readonly T[]): T[] {
  let anchor = -Infinity
  const keyed = [...chapters].reverse().map((chapter, index) => {
    const n = chapter.number
    const isNumbered = typeof n === 'number' && Number.isFinite(n)
    if (isNumbered) anchor = n
    return { chapter, key: anchor, index }
  })

  keyed.sort((a, b) => (a.key !== b.key ? a.key - b.key : a.index - b.index))
  return keyed.map((k) => k.chapter)
}
