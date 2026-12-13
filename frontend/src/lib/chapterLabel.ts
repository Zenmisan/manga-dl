const SLUG = /^(?:ch|chap|chapter|episode|ep)[-_ ]?(\d+(?:[.-]\d+)?)$/i

function fromSlug(raw: string): string | null {
  const last = raw.split('/').filter(Boolean).pop() ?? raw
  const m = last.match(SLUG)
  return m ? `Chapter ${m[1].replace('-', '.')}` : null
}

/**
 * Human label for the chapter being read: the source's chapter title when it
 * has one, otherwise a cleaned-up file name or URL slug ("ch-1" → "Chapter 1").
 */
export function formatChapterLabel(title: string | null | undefined, filename: string | null | undefined): string {
  const t = (title ?? '').trim()
  if (t) return fromSlug(t) ?? t
  const f = (filename ?? '').trim().replace(/\.(cbz|zip|epub)$/i, '')
  if (!f) return 'Chapter'
  return fromSlug(f) ?? f
}
