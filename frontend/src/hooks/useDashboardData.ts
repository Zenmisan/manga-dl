import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useLibrary, useHistory, QK } from '../lib/queries'
import api from '../lib/api'
import { useAppStore } from '../lib/store'
import { saveLocalManga, getAllLocalManga, deleteLocalMangaBatch, deleteLocalMangaBySeries, type LocalMangaEntry } from '../lib/localLibrary'
import { getSubscriptions, getCachedSubscriptions, removeSubscription, type SupabaseSubscription } from '../lib/supabaseSubscriptions'
import { inspectArchive } from '../lib/archiveInspector'
import { getReadCount } from '../lib/readTracking'
import { getMangaCategoryList, getCategories } from '../lib/categories'
import { supabase } from '../lib/supabase'
import { useOnlineStatus } from './useOnlineStatus'

export interface LibraryItem {
  title: string
  files: string[]
  chapters_downloading: number
  chapters_failed: number
  isLocal?: boolean
  localId?: string
  localIds?: string[]
  total_chapters?: number
  provider?: string
  provider_manga_id?: string
  subscribed?: boolean
  cover_url?: string | null
  type?: 'manga' | 'novel'
}

async function buildLocalMangaEntry(file: File): Promise<LocalMangaEntry> {
  const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  try {
    const inspection = await inspectArchive(file, file.name)
    return {
      id,
      title: inspection.seriesTitle || file.name.replace(/\.(cbz|zip|epub)$/i, ''),
      seriesTitle: inspection.seriesTitle,
      filename: file.name,
      fileSize: file.size,
      addedAt: Date.now(),
      file,
      chaptersCount: inspection.chapters.length,
      rangeStart: inspection.rangeStart,
      rangeEnd: inspection.rangeEnd,
      chaptersSummary: inspection.chapters.map(c => ({ id: c.id, number: c.chapterNumber, title: c.title, filePath: c.filePath })),
      type: inspection.type || (file.name.toLowerCase().endsWith('.epub') ? 'novel' : 'manga'),
    }
  } catch {
    const title = file.name.replace(/\.(cbz|zip|epub)$/i, '')
    return {
      id,
      title,
      filename: file.name,
      fileSize: file.size,
      addedAt: Date.now(),
      file,
      type: file.name.toLowerCase().endsWith('.epub') ? 'novel' : 'manga',
    }
  }
}

export type LastReadEntry = { provider: string; mangaId: string; chapterId: string; mangaTitle: string; chapterTitle: string }

export function useDashboardData() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const isOnline = useOnlineStatus()
  const { data: libraryRaw, isLoading: libraryLoading, isFetching: refreshing, isError: backendDown, refetch: refetchLibrary } = useLibrary(isOnline)
  const { data: historyRaw } = useHistory(isOnline)
  const loading = isOnline ? libraryLoading : false
  const backendDownRef = useRef(false)
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const [selectedManga, setSelectedManga] = useState<LibraryItem | null>(null)
  const [pinnedFiles, setPinnedFiles] = useState<string[]>([])
  const [uploading, setUploading] = useState(false)
  const [isDesktop, setIsDesktop] = useState(false)
  const [sort, setSort] = useState<'default' | 'title-asc' | 'title-desc' | 'downloaded' | 'last-read' | 'unread-count'>('default')
  const [filter, setFilter] = useState<'all' | 'subscribed' | 'downloading' | 'failed' | 'unread' | 'downloaded-only' | 'started' | 'completed'>('all')
  const [selectMode, setSelectMode] = useState(false)
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set())
  const { gridColumns } = useAppStore()
  const [showSortPanel, setShowSortPanel] = useState(false)
  const [activeCategory, setActiveCategoryState] = useState<string | null>(() => {
    try {
      // Only the URL decides the category: a bare /r always opens on "All".
      return new URLSearchParams(window.location.search).get('category') || null
    } catch {
      return null
    }
  })

  const setActiveCategory = useCallback((cat: string | null) => {
    setActiveCategoryState(cat)
    try {
      sessionStorage.removeItem('manga-dl-active-category') // legacy key; no longer read
      if (cat) {
        const url = new URL(window.location.href)
        url.searchParams.set('category', cat)
        window.history.replaceState(null, '', url.pathname + url.search)
      } else {
        const url = new URL(window.location.href)
        url.searchParams.delete('category')
        window.history.replaceState(null, '', url.pathname + (url.search ? url.search : ''))
      }
    } catch { /* non-fatal */ }
  }, [])
  const [categories] = useState(() => getCategories())
  // Bumped whenever a title's status changes so filtered views recompute.
  const [categoryRev, setCategoryRev] = useState(0)
  const bumpCategories = useCallback(() => setCategoryRev(r => r + 1), [])
  const [localItems, setLocalItems] = useState<LibraryItem[]>([])
  const [supabaseSubItems, setSupabaseSubItems] = useState<LibraryItem[]>(() => {
    const cached = getCachedSubscriptions()
    return cached.map((s: SupabaseSubscription) => ({
      title: s.title,
      files: [],
      chapters_downloading: 0,
      chapters_failed: 0,
      cover_url: s.cover_url,
      subscribed: true,
      total_chapters: 0,
      provider: s.provider,
      provider_manga_id: s.manga_id,
      type: s.type,
    }))
  })
  const [bannerDismissed, setBannerDismissed] = useState(false)
  const [isDragOver, setIsDragOver] = useState(false)
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [userId, setUserId] = useState<string | null>(null)

  const isAdmin = userEmail === 'zenmisan@gmail.com'

  const items = useMemo<LibraryItem[]>(() => {
    // CBZ downloads from backend (file-based library)
    const backend = (libraryRaw as LibraryItem[] ?? []).map(item => ({
      ...item,
      title: item.title ?? '',
      files: item.files ?? [],
      chapters_downloading: item.chapters_downloading ?? 0,
      chapters_failed: item.chapters_failed ?? 0,
    }))

    // Deduplicate: Supabase subs take precedence; skip any that already appear in backend
    const backendTitles = new Set(backend.map(i => i.title.toLowerCase().trim()))
    const dedupedSubs = supabaseSubItems.filter(
      i => !backendTitles.has((i.title ?? '').toLowerCase().trim())
    )

    return [...localItems, ...backend, ...dedupedSubs]
  }, [libraryRaw, localItems, supabaseSubItems])

  const lastReadMap = useMemo<Record<string, LastReadEntry>>(() => {
    const map: Record<string, LastReadEntry> = {}
    for (const entry of (historyRaw ?? []) as Array<{ manga_title?: string; provider?: string; provider_id?: string; manga_id: string; chapter_id: string; chapter_title?: string }>) {
      const key = entry.manga_title?.toLowerCase().trim()
      // /users/history returns `provider`; older cached shapes used `provider_id`.
      const provider = entry.provider ?? entry.provider_id
      if (key && provider && !map[key]) {
        map[key] = {
          provider,
          mangaId: entry.manga_id,
          chapterId: entry.chapter_id,
          mangaTitle: entry.manga_title ?? '',
          chapterTitle: entry.chapter_title ?? '',
        }
      }
    }
    return map
  }, [historyRaw])

  useEffect(() => {
    backendDownRef.current = backendDown
    if (!backendDown) {
      const id = requestAnimationFrame(() => setBannerDismissed(false))
      return () => cancelAnimationFrame(id)
    }
  }, [backendDown])

  useEffect(() => {
    if (!('Capacitor' in window)) return
    import('@capacitor/core').then(({ Capacitor }) => {
      if (!Capacitor.isNativePlatform()) return
      import('@capacitor/app').then(({ App }) => {
        const handle = App.addListener('backButton', () => {
          if (window.confirm('Exit manga-dl?')) App.exitApp()
        })
        return () => { handle.then((h: { remove(): void }) => h.remove()) }
      }).catch(() => {})
    }).catch(() => {})
  }, [])

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files
    if (!fileList || fileList.length === 0) return

    setUploading(true)

    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i]

      // 1. Always parse and persist to local IndexedDB for instant UI availability
      try {
        const entry = await buildLocalMangaEntry(file)
        await saveLocalManga(entry)
        const newItem: LibraryItem = {
          title: entry.title,
          files: [entry.filename],
          chapters_downloading: 0,
          chapters_failed: 0,
          isLocal: true,
          localId: entry.id,
          total_chapters: entry.chaptersCount || 1,
          type: entry.type || (entry.filename.toLowerCase().endsWith('.epub') ? 'novel' : 'manga'),
        }
        setLocalItems(prev => [newItem, ...prev.filter(x => x.localId !== entry.id)])
      } catch (err) {
        console.warn(`Local save note for ${file.name}:`, err)
      }

      // 2. If backend is online and network is reachable, also sync to backend library
      if (!backendDownRef.current && isOnline) {
        const formData = new FormData()
        formData.append('file', file)

        try {
          await api.post('/library/upload', formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          })
        } catch (err: unknown) {
          const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
          console.warn(`Backend upload notice for ${file.name}: ${msg || 'Using local copy.'}`)
        }
      }
    }

    setUploading(false)
    if (!backendDownRef.current && isOnline) {
      refetchLibrary()
    }
  }

  // T4: Drag-and-drop CBZ import (Tauri desktop only)
  useEffect(() => {
    if (!('__TAURI_INTERNALS__' in window)) return
    import('@tauri-apps/api/event').then(({ listen }) => {
      const unlistenEnter = listen('tauri://drag-enter', () => setIsDragOver(true))
      const unlistenLeave = listen('tauri://drag-leave', () => setIsDragOver(false))
      const unlistenDrop = listen<{ paths: string[] }>('tauri://drag-drop', async ({ payload }) => {
        setIsDragOver(false)
        const cbzPaths = payload.paths.filter(p => p.endsWith('.cbz') || p.endsWith('.zip') || p.endsWith('.epub'))
        for (const filePath of cbzPaths) {
          try {
            const { readFile } = await import('@tauri-apps/plugin-fs')
            const bytes = await readFile(filePath)
            const filename = filePath.split('/').pop() || filePath.split('\\').pop() || 'unknown.cbz'
            const file = new File([bytes], filename, { type: 'application/zip' })
            const fakeEvent = { target: { files: [file] } } as unknown as React.ChangeEvent<HTMLInputElement>
            await handleUpload(fakeEvent)
          } catch (e) {
            console.warn('Drag-drop import failed:', e)
          }
        }
      })
      return () => {
        unlistenEnter.then(fn => fn())
        unlistenLeave.then(fn => fn())
        unlistenDrop.then(fn => fn())
      }
    }).catch(() => {})
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsDesktop(!!(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__)

    getAllLocalManga().then(localEntries => {
      if (localEntries.length === 0) return
      const seriesMap = new Map<string, LibraryItem>()
      for (const e of localEntries.sort((a, b) => a.addedAt - b.addedAt)) {
        const sTitle = e.seriesTitle || e.title
        if (!seriesMap.has(sTitle)) {
          seriesMap.set(sTitle, {
            title: sTitle,
            files: [e.filename],
            chapters_downloading: 0,
            chapters_failed: 0,
            isLocal: true,
            localId: e.id,
            localIds: [e.id],
            total_chapters: e.chaptersCount || 1,
            type: e.type || (e.filename.toLowerCase().endsWith('.epub') ? 'novel' : 'manga'),
          })
        } else {
          const item = seriesMap.get(sTitle)!
          if (!item.files.includes(e.filename)) item.files.push(e.filename)
          if (!item.localIds) item.localIds = [item.localId || e.id]
          if (!item.localIds.includes(e.id)) item.localIds.push(e.id)
          item.total_chapters = (item.total_chapters || 0) + (e.chaptersCount || 1)
          if (!item.type && e.type) item.type = e.type
        }
      }
      setLocalItems(Array.from(seriesMap.values()))
    }).catch(() => {})

    const loadSupabaseSubs = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return
      try {
        const subs = await getSubscriptions()
        setSupabaseSubItems(subs.map((s: SupabaseSubscription) => ({
          title: s.title,
          files: [],
          chapters_downloading: 0,
          chapters_failed: 0,
          cover_url: s.cover_url,
          subscribed: true,
          total_chapters: 0,
          provider: s.provider,
          provider_manga_id: s.manga_id,
          type: s.type,
        })))
      } catch { /* non-fatal */ }
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUserEmail(session?.user?.email || null)
      setUserId(session?.user?.id ?? null)
      if (session?.user) loadSupabaseSubs()
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      setUserEmail(session?.user?.email || null)
      setUserId(session?.user?.id ?? null)
      if (session?.user) loadSupabaseSubs()
    })

    const interval = setInterval(() => {
      const hasActive = (queryClient.getQueryData(QK.library) as LibraryItem[] | undefined)
        ?.some(i => i.chapters_downloading > 0)
      if (hasActive) {
        queryClient.invalidateQueries({ queryKey: QK.library })
      }
    }, 5000)

    return () => {
      clearInterval(interval)
      subscription.unsubscribe()
    }
  }, [queryClient])

  // Automatically refresh library and subscriptions when network reconnects
  useEffect(() => {
    if (isOnline) {
      refetchLibrary()
      getSubscriptions().then(subs => {
        setSupabaseSubItems(subs.map((s: SupabaseSubscription) => ({
          title: s.title,
          files: [],
          chapters_downloading: 0,
          chapters_failed: 0,
          cover_url: s.cover_url,
          subscribed: true,
          total_chapters: 0,
          provider: s.provider,
          provider_manga_id: s.manga_id,
          type: s.type,
        })))
      }).catch(() => {})
    }
  }, [isOnline, refetchLibrary])

  const handleScanFolder = async () => {
    try {
      const { open } = await import('@tauri-apps/plugin-dialog')
      const { readDir } = await import('@tauri-apps/plugin-fs')

      const selected = await open({
        multiple: false,
        directory: true,
        title: "Select Manga Folder"
      })

      if (!selected) return

      setUploading(true)
      const entries = await readDir(selected)
      const validArchives = entries.filter(e => e.isFile && (e.name.endsWith('.cbz') || e.name.endsWith('.zip') || e.name.endsWith('.epub')))
      
      let importedCount = 0
      for (const entry of validArchives) {
        const fullPath = `${selected}/${entry.name}`
        try {
          const { readFile } = await import('@tauri-apps/plugin-fs')
          const bytes = await readFile(fullPath)
          const file = new File([bytes], entry.name, { type: 'application/zip' })
          const localEntry = await buildLocalMangaEntry(file)
          await saveLocalManga(localEntry)
          setLocalItems(prev => [{
            title: localEntry.title,
            files: [localEntry.filename],
            chapters_downloading: 0,
            chapters_failed: 0,
            isLocal: true,
            localId: localEntry.id,
            total_chapters: localEntry.chaptersCount || 1,
            type: localEntry.type || (localEntry.filename.toLowerCase().endsWith('.epub') ? 'novel' : 'manga'),
          }, ...prev])
          importedCount++
        } catch (e) {
          console.warn(`Failed to import ${entry.name}:`, e)
        }
      }
      setUploading(false)
      alert(`Imported ${importedCount} local manga archive(s) into your session library.`)
    } catch (e) {
      setUploading(false)
      console.error('Scan folder failed:', e)
    }
  }

  const handleDeleteItem = async (item: LibraryItem) => {
    if (!window.confirm(`Remove "${item.title}" from your library?`)) return
    if (item.isLocal) {
      const idsToDelete = item.localIds && item.localIds.length > 0
        ? item.localIds
        : (item.localId ? [item.localId] : [])
      if (idsToDelete.length > 0) {
        await deleteLocalMangaBatch(idsToDelete)
      }
      await deleteLocalMangaBySeries(item.title)
      setLocalItems(prev => prev.filter(i => i.title !== item.title && (!item.localId || i.localId !== item.localId)))
    } else if (item.provider && item.provider_manga_id) {
      try {
        await removeSubscription(item.provider, item.provider_manga_id)
        setSupabaseSubItems(prev => prev.filter(
          i => !(i.provider === item.provider && i.provider_manga_id === item.provider_manga_id)
        ))
        // Also remove from localStorage cache
        const scopedSubsKey = `manga-dl-local-subs:${userId ?? 'anon'}`
        const scopedMetaKey = `manga-dl-local-sub-meta:${userId ?? 'anon'}`
        const key = `${item.provider}:${item.provider_manga_id}`
        try {
          const subs: string[] = JSON.parse(localStorage.getItem(scopedSubsKey) || '[]')
          localStorage.setItem(scopedSubsKey, JSON.stringify(subs.filter(k => k !== key)))
          const meta: Record<string, unknown> = JSON.parse(localStorage.getItem(scopedMetaKey) || '{}')
          delete meta[key]
          localStorage.setItem(scopedMetaKey, JSON.stringify(meta))
        } catch { /* non-fatal */ }
        refetchLibrary()
      } catch {
        alert('Failed to remove item.')
      }
    }
  }

  const handleBulkDelete = async () => {
    if (selectedItems.size === 0) return
    if (!window.confirm(`Remove ${selectedItems.size} selected item(s)?`)) return
    for (const title of selectedItems) {
      const item = items.find(i => i.title === title)
      if (item) {
        if (item.isLocal) {
          const idsToDelete = item.localIds && item.localIds.length > 0
            ? item.localIds
            : (item.localId ? [item.localId] : [])
          if (idsToDelete.length > 0) {
            await deleteLocalMangaBatch(idsToDelete)
          }
          await deleteLocalMangaBySeries(item.title)
          setLocalItems(prev => prev.filter(i => i.title !== item.title && (!item.localId || i.localId !== item.localId)))
        } else if (item.provider && item.provider_manga_id) {
          try {
            await removeSubscription(item.provider, item.provider_manga_id)
            const key = `${item.provider}:${item.provider_manga_id}`
            const scopedSubsKey = `manga-dl-local-subs:${userId ?? 'anon'}`
            const scopedMetaKey = `manga-dl-local-sub-meta:${userId ?? 'anon'}`
            try {
              const subs: string[] = JSON.parse(localStorage.getItem(scopedSubsKey) || '[]')
              localStorage.setItem(scopedSubsKey, JSON.stringify(subs.filter(k => k !== key)))
              const meta: Record<string, unknown> = JSON.parse(localStorage.getItem(scopedMetaKey) || '{}')
              delete meta[key]
              localStorage.setItem(scopedMetaKey, JSON.stringify(meta))
            } catch { /* non-fatal */ }
          } catch { /* ignore */ }
        }
      }
    }
    setSelectedItems(new Set())
    setSelectMode(false)
    setSupabaseSubItems(prev => prev.filter(i => !selectedItems.has(i.title)))
    refetchLibrary()
  }

  const togglePin = (title: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setPinnedFiles(prev => {
      const next = prev.includes(title) ? prev.filter(f => f !== title) : [...prev, title]
      localStorage.setItem('manga-dl-pinned', JSON.stringify(next))
      return next
    })
  }

  useEffect(() => {
    try {
      const stored = localStorage.getItem('manga-dl-pinned')
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (stored) setPinnedFiles(JSON.parse(stored))
    } catch { /* non-fatal */ }
  }, [])

  const displayedItems = useMemo(() => {
    let list = items

    if (activeCategory) {
      list = list.filter(i => getMangaCategoryList(i.title).includes(activeCategory))
    }

    if (filter === 'subscribed') list = list.filter(i => i.subscribed)
    else if (filter === 'downloading') list = list.filter(i => i.chapters_downloading > 0)
    else if (filter === 'failed') list = list.filter(i => i.chapters_failed > 0)
    else if (filter === 'downloaded-only') list = list.filter(i => i.files.length > 0)
    else if (filter === 'unread') list = list.filter(i => {
      const read = getReadCount(i.provider || '', i.provider_manga_id || '')
      return (i.total_chapters || i.files.length) - read > 0
    })
    else if (filter === 'started') list = list.filter(i => {
      const read = getReadCount(i.provider || '', i.provider_manga_id || '')
      return read > 0
    })
    else if (filter === 'completed') list = list.filter(i => {
      const total = i.total_chapters || i.files.length
      const read = getReadCount(i.provider || '', i.provider_manga_id || '')
      return total > 0 && read >= total
    })

    const pinned = list.filter(i => pinnedFiles.includes(i.title))
    const unpinned = list.filter(i => !pinnedFiles.includes(i.title))

    const sortFn = (a: LibraryItem, b: LibraryItem) => {
      switch (sort) {
        case 'title-asc': return a.title.localeCompare(b.title)
        case 'title-desc': return b.title.localeCompare(a.title)
        case 'downloaded': return b.files.length - a.files.length
        case 'unread-count': {
          const unreadA = (a.total_chapters || a.files.length) - getReadCount(a.provider || '', a.provider_manga_id || '')
          const unreadB = (b.total_chapters || b.files.length) - getReadCount(b.provider || '', b.provider_manga_id || '')
          return unreadB - unreadA
        }
        default: return 0
      }
    }

    return [...pinned.sort(sortFn), ...unpinned.sort(sortFn)]
  // categoryRev is intentional: statuses live in localStorage, so this is the only signal they changed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, activeCategory, filter, pinnedFiles, sort, categoryRev])

  return {
    navigate, queryClient, libraryRaw, loading, refreshing, backendDown, refetchLibrary,
    historyRaw, view, setView, selectedManga, setSelectedManga, pinnedFiles,
    uploading, isDesktop, sort, setSort, filter, setFilter, selectMode, setSelectMode,
    selectedItems, setSelectedItems, gridColumns, showSortPanel, setShowSortPanel,
    activeCategory, setActiveCategory, categories, bumpCategories, localItems, bannerDismissed,
    setBannerDismissed, isDragOver, isAdmin, items, lastReadMap, handleUpload,
    handleScanFolder, handleDeleteItem, handleBulkDelete, togglePin, displayedItems,
  }
}
