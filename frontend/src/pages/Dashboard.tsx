import { useState, useCallback, useRef, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Book, Sparkles, Upload, Search, X } from 'lucide-react'
import { useDashboardData } from '../hooks/useDashboardData'
import { DashboardHeader } from '../components/dashboard/DashboardHeader'
import { DashboardCategoryTabs } from '../components/dashboard/DashboardCategoryTabs'
import { DashboardSortFilterPanel } from '../components/dashboard/DashboardSortFilterPanel'
import { DashboardBulkActionBar } from '../components/dashboard/DashboardBulkActionBar'
import { DashboardMangaCard } from '../components/dashboard/DashboardMangaCard'
import { ThemedSkeletonGrid } from '../components/common/ThemedLoader'
import type { LibraryItem } from '../hooks/useDashboardData'
import { usePageTitle } from '../lib/usePageTitle'
import { markAllRead } from '../lib/readTracking'
import { fetchLibraryChapters } from '../lib/libraryChapters'
import { sortChaptersForDownload } from '../lib/chapterOrder'
import { clientDownloader } from '../lib/clientDownloader'
import { DEFAULT_CATEGORIES, getMangaCategoryList, getStatusFromList, setMangaStatus } from '../lib/categories'
import { useToast } from '../components/common/Toast'

export default function Dashboard() {
  usePageTitle('Library')
  const {
    navigate, loading, refreshing, refetchLibrary, view, setView,
    uploading, isDesktop, sort, setSort, filter, setFilter, selectMode, setSelectMode,
    selectedItems, setSelectedItems, showSortPanel, setShowSortPanel,
    activeCategory, setActiveCategory, categories, isAdmin, lastReadMap, handleUpload,
    handleScanFolder, handleDeleteItem, handleBulkDelete, togglePin, displayedItems,
    pinnedFiles, bumpCategories,
  } = useDashboardData()
  const { show: toast } = useToast()

  const [density, setDensity] = useState<'large' | 'compact'>(() =>
    (localStorage.getItem('manga-dl-library-density') as 'large' | 'compact') ?? 'large'
  )
  const [searchQuery, setSearchQuery] = useState('')
  const isMobileScreen = typeof window !== 'undefined' && window.innerWidth < 768
  const [isSearchExpanded, setIsSearchExpanded] = useState(isMobileScreen)
  const [contentFilter, setContentFilter] = useState<'all' | 'manga' | 'novel'>('all')
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; item: LibraryItem } | null>(null)
  const [readTrackingRev, setReadTrackingRev] = useState(0)
  const ctxMenuRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const searchContainerRef = useRef<HTMLDivElement>(null)

  const handleOpenContextMenu = useCallback((item: LibraryItem, e: React.MouseEvent) => {
    if (selectMode) return
    e.preventDefault()
    e.stopPropagation()
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - 200))
    // Menu is ~3 actions + 5 statuses tall; keep it on screen.
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - 440))
    setContextMenu({ x, y, item })
  }, [selectMode])

  const handleMarkAsRead = useCallback(async (item: LibraryItem) => {
    setContextMenu(null)
    if (item.isLocal) {
      const localId = item.localId || item.title
      const files = item.files || []
      markAllRead('local', localId, files)
      setReadTrackingRev((r) => r + 1)
    } else if (item.provider && item.provider_manga_id) {
      try {
        const chs = (await fetchLibraryChapters(item.provider, item.provider_manga_id)).map(c => c.id)
        if (chs.length > 0) {
          markAllRead(item.provider, item.provider_manga_id, chs)
          setReadTrackingRev((r) => r + 1)
          toast(`Marked ${chs.length} chapters of ${item.title} as read`, 'success')
        }
      } catch (e) {
        console.error('Failed to mark all chapters as read:', e)
        toast(`Couldn't load chapters for ${item.title}`, 'error')
      }
    }
  }, [toast])

  const handleDownloadAll = useCallback(async (item: LibraryItem) => {
    setContextMenu(null)
    if (item.isLocal || !item.provider || !item.provider_manga_id) {
      toast('This title is already stored locally', 'info')
      return
    }
    const provider = item.provider
    const mangaId = item.provider_manga_id
    try {
      const chapters = sortChaptersForDownload(await fetchLibraryChapters(provider, mangaId))
      if (chapters.length === 0) {
        toast(`No chapters found for ${item.title}`, 'error')
        return
      }
      clientDownloader.enqueueBulk(chapters.map(ch => ({
        provider,
        mangaId,
        chapterId: ch.id,
        mangaTitle: item.title,
        chapterTitle: ch.title,
        chapterNumber: ch.number,
      })))
      toast(`Queued ${chapters.length} chapters of ${item.title}`, 'success')
    } catch (e) {
      console.error('Failed to queue downloads:', e)
      toast(`Couldn't load chapters for ${item.title}`, 'error')
    }
  }, [toast])

  useEffect(() => {
    if (!contextMenu) return
    const handlePointerDown = (e: PointerEvent) => {
      if (ctxMenuRef.current && !ctxMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null)
      }
    }
    const handleContextMenuDismiss = (e: MouseEvent) => {
      if (ctxMenuRef.current && !ctxMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null)
    }
    const handleScroll = () => setContextMenu(null)

    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('contextmenu', handleContextMenuDismiss)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('scroll', handleScroll, true)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('contextmenu', handleContextMenuDismiss)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [contextMenu])

  const isExpanded = isSearchExpanded || searchQuery.length > 0

  const handleOpenSearch = useCallback(() => {
    setIsSearchExpanded(true)
    setTimeout(() => searchInputRef.current?.focus(), 60)
  }, [])

  const handleClearOrCloseSearch = useCallback(() => {
    if (searchQuery) {
      setSearchQuery('')
      searchInputRef.current?.focus()
    } else if (!isMobileScreen) {
      setIsSearchExpanded(false)
      searchInputRef.current?.blur()
    }
  }, [searchQuery, isMobileScreen])

  const handleSearchBlur = useCallback((e: React.FocusEvent) => {
    if (searchContainerRef.current?.contains(e.relatedTarget as Node)) {
      return
    }
    if (!searchQuery.trim() && !isMobileScreen) {
      setIsSearchExpanded(false)
    }
  }, [searchQuery, isMobileScreen])

  const handleSearchKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (searchQuery) {
        setSearchQuery('')
      } else {
        setIsSearchExpanded(false)
        searchInputRef.current?.blur()
      }
    }
  }, [searchQuery])

  const handleSetDensity = useCallback((d: 'large' | 'compact') => {
    localStorage.setItem('manga-dl-library-density', d)
    setDensity(d)
  }, [])

  const handleToggleSelect = (title: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setSelectedItems(prev => {
      const next = new Set(prev)
      if (next.has(title)) next.delete(title)
      else next.add(title)
      return next
    })
  }

  const filteredItems = displayedItems
    .filter(item => contentFilter === 'all' || (item.type ?? 'manga') === contentFilter)
    .filter(item => !searchQuery.trim() || item.title.toLowerCase().includes(searchQuery.trim().toLowerCase()))

  const gridStyle = view === 'grid' ? {
    display: 'grid' as const,
    gridTemplateColumns: `repeat(auto-fill, minmax(${density === 'large' ? 140 : 100}px, 1fr))`,
    gap: density === 'large' ? 18 : 10,
  } : undefined

  if (loading) {
    return (
      <div className="min-h-full flex flex-col">
        <div style={{ height: 62, background: 'var(--surface)', borderBottom: '1px solid var(--border)', marginBottom: 0 }} />
        <div className="px-4 md:px-6 pt-6">
          <ThemedSkeletonGrid count={12} columns="repeat(auto-fill, minmax(150px, 1fr))" />
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-full flex flex-col relative">
      <DashboardHeader
        refreshing={refreshing}
        refetchLibrary={refetchLibrary}
        isAdmin={isAdmin}
        isDesktop={isDesktop}
        uploading={uploading}
        handleScanFolder={handleScanFolder}
        handleUpload={handleUpload}
        showSortPanel={showSortPanel}
        setShowSortPanel={setShowSortPanel}
        sort={sort}
        filter={filter}
        selectMode={selectMode}
        setSelectMode={setSelectMode}
        setSelectedItems={setSelectedItems}
        view={view}
        setView={setView}
        density={density}
        setDensity={handleSetDensity}
        totalCount={searchQuery ? filteredItems.length : displayedItems.length}
      />

      <div className="px-4 md:px-6 pt-4 pb-28 flex-1">
        {/* Library search bar — animated expandable icon to full-width input */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
          <motion.div
            ref={searchContainerRef}
            initial={false}
            animate={{
              width: isExpanded ? '100%' : 36,
              borderColor: isExpanded ? 'var(--accent, #ef4444)' : 'var(--border)',
            }}
            transition={{ type: 'spring', damping: 25, stiffness: 320 }}
            whileHover={!isExpanded ? { scale: 1.05 } : undefined}
            whileTap={!isExpanded ? { scale: 0.95 } : undefined}
            role={isExpanded ? 'search' : 'button'}
            tabIndex={isExpanded ? -1 : 0}
            aria-label={isExpanded ? 'Search library' : 'Filter library'}
            title={isExpanded ? undefined : 'Filter library by title'}
            onClick={() => {
              if (!isExpanded) {
                handleOpenSearch()
              }
            }}
            onKeyDown={e => {
              if (!isExpanded && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault()
                handleOpenSearch()
              }
            }}
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              height: 36,
              borderRadius: 10,
              borderWidth: 1,
              borderStyle: 'solid',
              background: 'var(--surface)',
              overflow: 'hidden',
              cursor: isExpanded ? 'default' : 'pointer',
              userSelect: isExpanded ? 'auto' : 'none',
            }}
          >
            {/* Search icon trigger / indicator */}
            <div
              style={{
                width: 36,
                height: 36,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                color: isExpanded ? 'var(--accent, #ef4444)' : 'var(--muted3)',
                transition: 'color 0.2s ease',
              }}
            >
              <Search style={{ width: 14, height: 14 }} />
            </div>

            {/* Expandable input field */}
            <input
              ref={searchInputRef}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              onBlur={handleSearchBlur}
              onKeyDown={handleSearchKeyDown}
              placeholder="Filter library…"
              aria-label="Filter library by title"
              tabIndex={isExpanded ? 0 : -1}
              style={{
                flex: 1,
                minWidth: 0,
                background: 'none',
                border: 'none',
                outline: 'none',
                fontSize: 13,
                color: 'var(--fg)',
                opacity: isExpanded ? 1 : 0,
                pointerEvents: isExpanded ? 'auto' : 'none',
                transition: 'opacity 0.15s ease',
                padding: '0 4px',
              }}
            />

            {/* Clear query or collapse button */}
            {isExpanded && (
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={handleClearOrCloseSearch}
                aria-label={searchQuery ? 'Clear search' : 'Close search'}
                title={searchQuery ? 'Clear search' : 'Close search'}
                style={{
                  width: 32,
                  height: 32,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--muted3)',
                  marginRight: 2,
                  borderRadius: 6,
                }}
              >
                <X style={{ width: 13, height: 13 }} />
              </button>
            )}
          </motion.div>
        </div>

        <DashboardCategoryTabs
          categories={categories}
          activeCategory={activeCategory}
          setActiveCategory={setActiveCategory}
        />

        {/* Content type filter pills */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 4 }}>
          {(['all', 'manga', 'novel'] as const).map(t => (
            <button
              key={t}
              onClick={() => setContentFilter(t)}
              style={{
                padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 500,
                border: '1px solid', cursor: 'pointer',
                background: contentFilter === t ? 'var(--accent, #ef4444)' : 'var(--surface)',
                borderColor: contentFilter === t ? 'var(--accent, #ef4444)' : 'var(--border)',
                color: contentFilter === t ? '#fff' : 'var(--muted2)',
              }}
            >{t.charAt(0).toUpperCase() + t.slice(1)}</button>
          ))}
        </div>

        <DashboardSortFilterPanel
          show={showSortPanel}
          sort={sort}
          setSort={setSort}
          filter={filter}
          setFilter={setFilter}
        />

        {filteredItems.length === 0 && searchQuery ? (
          <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--muted2)', fontSize: 14 }}>
            No manga matching "{searchQuery}"
          </div>
        ) : filteredItems.length === 0 && (activeCategory || filter !== 'all' || contentFilter !== 'all') ? (
          <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--muted2)', fontSize: 14, maxWidth: 420, margin: '0 auto', lineHeight: 1.7 }}>
            <p style={{ margin: '0 0 6px', fontWeight: 800, color: 'var(--fg)' }}>
              {activeCategory ? `No titles in ${activeCategory} yet` : 'No titles match this filter'}
            </p>
            <p style={{ margin: '0 0 18px' }}>
              {activeCategory
                ? 'Right-click (or long-press) a title in your library and choose a status to add it here.'
                : 'Try a different filter to see the rest of your library.'}
            </p>
            <button
              onClick={() => { setActiveCategory(null); setFilter('all'); setContentFilter('all') }}
              className="btn-secondary"
              style={{ fontSize: 12 }}
            >
              Show all titles
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          /* Hallmark · genre: atmospheric · empty state redesign · R2 Dashboard */
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="relative mt-10"
            style={{ maxWidth: 680 }}
          >
            {/* Atmospheric bloom */}
            <div
              className="absolute pointer-events-none select-none"
              aria-hidden="true"
              style={{
                top: -80, left: -60, width: 380, height: 320,
                background: 'radial-gradient(ellipse at center, var(--accent-muted) 0%, transparent 70%)',
                opacity: 0.35,
              }}
            />

            <div className="relative z-10 flex flex-col md:flex-row gap-10 items-start">
              {/* Left: text + actions */}
              <div className="flex-1 min-w-0">
                <div style={{ width: 52, height: 52, borderRadius: 14, background: 'var(--surface)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 18 }}>
                  <Book style={{ width: 22, height: 22, color: 'var(--muted3)' }} />
                </div>
                <h2 style={{ fontSize: 26, fontWeight: 900, color: 'var(--fg)', margin: '0 0 10px', lineHeight: 1.2, letterSpacing: '-0.015em' }}>
                  Nothing here yet.
                </h2>
                <p style={{ fontSize: 13, color: 'var(--muted2)', lineHeight: 1.7, margin: '0 0 26px', maxWidth: 320 }}>
                  Search 50+ manga sources or drop your local CBZ archives to build your library.
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    onClick={() => navigate('/search')}
                    className="btn-primary"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12 }}
                  >
                    <Sparkles style={{ width: 14, height: 14 }} aria-hidden="true" />
                    Browse Sources
                  </button>
                  <label
                    className="btn-secondary"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 12 }}
                  >
                    <input type="file" multiple className="hidden" accept=".zip,.cbz,.epub" onChange={handleUpload} aria-label="Upload manga archives" />
                    <Upload style={{ width: 14, height: 14 }} aria-hidden="true" />
                    Upload Archives
                  </label>
                </div>
              </div>

              {/* Right: decorative placeholder covers (desktop only) */}
              <div className="hidden md:grid grid-cols-3 gap-2 shrink-0 pt-2" aria-hidden="true">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    style={{
                      width: 76,
                      height: 108,
                      borderRadius: 8,
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      opacity: Math.max(0.08, 0.28 - i * 0.04),
                    }}
                  />
                ))}
              </div>
            </div>
          </motion.div>
        ) : (
          <div style={gridStyle} className={view === 'list' ? 'flex flex-col gap-2' : 'lib-grid'}>
            {filteredItems.map((item: LibraryItem, idx: number) => {
              const lastRead = lastReadMap[item.title?.toLowerCase().trim() ?? '']
              const isSelected = selectedItems.has(item.title)
              const isPinned = pinnedFiles.includes(item.title)

              return (
                <DashboardMangaCard
                  key={item.title}
                  item={item}
                  idx={idx}
                  view={view}
                  density={density}
                  selectMode={selectMode}
                  isSelected={isSelected}
                  isPinned={isPinned}
                  lastRead={lastRead}
                  navigate={navigate}
                  onToggleSelect={handleToggleSelect}
                  onTogglePin={togglePin}
                  onDelete={handleDeleteItem}
                  onContextMenu={handleOpenContextMenu}
                  readTrackingRev={readTrackingRev}
                />
              )
            })}
          </div>
        )}
      </div>

      {/* Right-click / long-press context menu on every screen size (single instance) */}
      {contextMenu && (
        <div
          ref={ctxMenuRef}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[200]"
          style={{
            top: contextMenu.y,
            left: contextMenu.x,
            background: 'rgba(12,12,12,0.97)',
            border: '1px solid rgba(255,255,255,0.10)',
            borderRadius: 12,
            padding: '4px',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            minWidth: 180,
            boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
          }}
        >
          {[
            {
              label: 'Mark as Read',
              action: () => handleMarkAsRead(contextMenu.item),
            },
            {
              label: 'Download All',
              action: () => handleDownloadAll(contextMenu.item),
            },
            {
              label: 'Remove from Library',
              action: () => {
                handleDeleteItem(contextMenu.item)
                setContextMenu(null)
              },
              danger: true,
            },
          ].map((row) => (
            <button
              key={row.label}
              onClick={() => row.action()}
              style={{
                display: 'flex',
                width: '100%',
                alignItems: 'center',
                padding: '10px 14px',
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 700,
                color: (row as { danger?: boolean }).danger ? 'var(--accent)' : 'var(--fg)',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                minHeight: 44,
                textAlign: 'left',
              }}
              onMouseEnter={(e) => {
                ;(e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.06)'
              }}
              onMouseLeave={(e) => {
                ;(e.currentTarget as HTMLElement).style.background = 'transparent'
              }}
            >
              {row.label}
            </button>
          ))}
          {(() => {
            const current = getStatusFromList(getMangaCategoryList(contextMenu.item.title))
            return (
              <div role="group" aria-label="Reading status" style={{ borderTop: '1px solid rgba(255,255,255,0.08)', marginTop: 4, paddingTop: 4 }}>
                <p style={{ margin: 0, padding: '6px 14px 2px', fontSize: 10, fontWeight: 800, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--muted3)' }}>
                  Status
                </p>
                {DEFAULT_CATEGORIES.map((status) => {
                  const active = status === current
                  return (
                    <button
                      key={status}
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        const item = contextMenu.item
                        setMangaStatus(item.title, active ? null : status)
                        bumpCategories()
                        setContextMenu(null)
                        toast(active ? `Removed ${item.title} from ${status}` : `Moved ${item.title} to ${status}`, 'success')
                      }}
                      style={{
                        display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'space-between',
                        padding: '8px 14px', borderRadius: 8, fontSize: 13, fontWeight: active ? 800 : 600,
                        color: active ? 'var(--accent)' : 'var(--fg)', background: 'transparent', border: 'none',
                        cursor: 'pointer', minHeight: 36, textAlign: 'left',
                      }}
                      onMouseEnter={(e) => { ;(e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.06)' }}
                      onMouseLeave={(e) => { ;(e.currentTarget as HTMLElement).style.background = 'transparent' }}
                    >
                      {status}
                      {active && <span aria-hidden="true">✓</span>}
                    </button>
                  )
                })}
              </div>
            )
          })()}
        </div>
      )}

      <DashboardBulkActionBar
        selectMode={selectMode}
        selectedItems={selectedItems}
        displayedItems={displayedItems}
        setSelectedItems={setSelectedItems}
        setSelectMode={setSelectMode}
        handleBulkDelete={handleBulkDelete}
      />
    </div>
  )
}
