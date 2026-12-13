import { supabase } from './supabase'

export const DEFAULT_CATEGORIES = ['Reading', 'Completed', 'On Hold', 'Plan to Read', 'Dropped']
const CAT_KEY = 'manga-dl-categories'
const ASSIGN_KEY = 'manga-dl-manga-categories'

export function getCategories(): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(CAT_KEY) || '[]') as string[]
    const merged = [...DEFAULT_CATEGORIES]
    for (const c of stored) { if (!merged.includes(c)) merged.push(c) }
    return merged
  } catch { /* non-fatal */ return DEFAULT_CATEGORIES }
}

export function addCategory(name: string) {
  try {
    const stored = JSON.parse(localStorage.getItem(CAT_KEY) || '[]') as string[]
    if (!stored.includes(name)) { stored.push(name); localStorage.setItem(CAT_KEY, JSON.stringify(stored)) }
  } catch { /* non-fatal */ }
  pushCategoriesToCloud()
}

export function removeCategory(name: string) {
  if (DEFAULT_CATEGORIES.includes(name)) return
  try {
    const stored = JSON.parse(localStorage.getItem(CAT_KEY) || '[]') as string[]
    localStorage.setItem(CAT_KEY, JSON.stringify(stored.filter(c => c !== name)))
    const assigns = getMangaCategories()
    for (const key of Object.keys(assigns)) {
      assigns[key] = assigns[key].filter(c => c !== name)
    }
    localStorage.setItem(ASSIGN_KEY, JSON.stringify(assigns))
  } catch { /* non-fatal */ }
  pushCategoriesToCloud()
}

function getMangaCategories(): Record<string, string[]> {
  try { return JSON.parse(localStorage.getItem(ASSIGN_KEY) || '{}') } catch { /* non-fatal */ return {} }
}

export function getMangaCategoryList(mangaTitle: string): string[] {
  if (!mangaTitle) return []
  return getMangaCategories()[mangaTitle.toLowerCase().trim()] || []
}

export function setMangaCategory(mangaTitle: string, category: string, assigned: boolean) {
  const all = getMangaCategories()
  const key = (mangaTitle ?? '').toLowerCase().trim()
  const current = new Set(all[key] || [])
  if (assigned) current.add(category); else current.delete(category)
  all[key] = [...current]
  localStorage.setItem(ASSIGN_KEY, JSON.stringify(all))
  pushCategoriesToCloud()
}

/**
 * Pure: return new assignments with `status` (one of DEFAULT_CATEGORIES) as the
 * title's only status. Custom categories are kept. `null` clears the status.
 */
export function applyStatus(
  assignments: Record<string, string[]>,
  mangaTitle: string,
  status: string | null,
): Record<string, string[]> {
  const key = (mangaTitle ?? '').toLowerCase().trim()
  const kept = (assignments[key] || []).filter(c => !DEFAULT_CATEGORIES.includes(c))
  return { ...assignments, [key]: status ? [...kept, status] : kept }
}

/** The status (one of DEFAULT_CATEGORIES) in a title's category list, if any. */
export function getStatusFromList(categories: string[]): string | null {
  return categories.find(c => DEFAULT_CATEGORIES.includes(c)) ?? null
}

/** Set (or clear with null) a title's reading status and sync it to the cloud. */
export function setMangaStatus(mangaTitle: string, status: string | null) {
  localStorage.setItem(ASSIGN_KEY, JSON.stringify(applyStatus(getMangaCategories(), mangaTitle, status)))
  pushCategoriesToCloud()
}

export function getMangasByCategory(category: string): string[] {
  const all = getMangaCategories()
  return Object.entries(all)
    .filter(([, cats]) => cats.includes(category))
    .map(([title]) => title)
}

async function pushCategoriesToCloud() {
  const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }))
  if (!session) return
  try {
    await supabase.from('user_categories').upsert({
      user_id: session.user.id,
      custom_categories: JSON.parse(localStorage.getItem(CAT_KEY) || '[]'),
      manga_assignments: getMangaCategories(),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' })
  } catch { /* non-fatal */ }
}

export async function syncCategoriesFromCloud() {
  const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }))
  if (!session) return
  const { data, error } = await supabase
    .from('user_categories')
    .select('custom_categories, manga_assignments')
    .eq('user_id', session.user.id)
    .maybeSingle()
  if (error || !data) return

  // Merge custom categories
  const stored: string[] = JSON.parse(localStorage.getItem(CAT_KEY) || '[]')
  const remote: string[] = data.custom_categories || []
  const merged = [...new Set([...stored, ...remote])]
  localStorage.setItem(CAT_KEY, JSON.stringify(merged))

  // Merge manga assignments
  const localAssigns = getMangaCategories()
  const remoteAssigns: Record<string, string[]> = data.manga_assignments || {}
  for (const [title, cats] of Object.entries(remoteAssigns)) {
    const local = new Set(localAssigns[title] || [])
    cats.forEach(c => local.add(c))
    localAssigns[title] = [...local]
  }
  localStorage.setItem(ASSIGN_KEY, JSON.stringify(localAssigns))
}
