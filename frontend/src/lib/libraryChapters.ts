import { ExtensionManager } from './extensions'

export interface LibraryChapter {
  id: string
  title: string
  number: number
}

/**
 * Fetch a title's chapter list through its in-browser source, the same way the
 * manga detail page does. Throws if the source is missing or fails.
 */
export async function fetchLibraryChapters(provider: string, mangaId: string): Promise<LibraryChapter[]> {
  const ext = await ExtensionManager.getInstance().getExtension(provider)
  if (!ext) throw new Error(`Source "${provider}" is not available`)
  const details = await (ext.getMangaDetail(mangaId) as Promise<{
    chapters?: Array<{ id: string; name?: string; title?: string; number?: number; chapter_number?: number }>
  }>)
  return (details.chapters || []).map(c => {
    const number = c.number ?? c.chapter_number ?? NaN
    return {
      id: c.id,
      title: c.title || c.name || (Number.isFinite(number) ? `Chapter ${number}` : 'Chapter'),
      number,
    }
  })
}
