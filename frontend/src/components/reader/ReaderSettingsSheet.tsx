import { useEffect, useRef } from 'react'
import { motion, AnimatePresence, useDragControls, type PanInfo } from 'framer-motion'
import { X, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { cn } from '../../lib/utils'
import { acquireScrollLock } from '../../lib/scrollLock'

interface ReaderFilters {
  brightness: number
  contrast: number
  grayscale: boolean
  invert: boolean
  sepia: boolean
}

interface Props {
  open: boolean
  onClose: () => void
  readingMode: 'webtoon' | 'manga' | 'manga-rtl' | 'vertical-pager'
  setReadingMode: (mode: 'webtoon' | 'manga' | 'manga-rtl' | 'vertical-pager') => void
  imageScale: 'fit-screen' | 'fit-width' | 'fit-height' | 'original'
  setImageScale: (scale: 'fit-screen' | 'fit-width' | 'fit-height' | 'original') => void
  readerFilters: ReaderFilters
  setReaderFilters: (partial: Partial<ReaderFilters>) => void
  resetReaderFilters: () => void
  skipReadChapters: boolean
  setSkipReadChapters: (v: boolean) => void
  isOnline: boolean
  webtoonGapless: boolean
  setWebtoonGapless: (v: boolean) => void
  showFooter: boolean
  setShowFooter: (v: boolean) => void
  showPageNumber: boolean
  setShowPageNumber: (v: boolean) => void
  zoomLevel: number
  setZoomLevel: (v: number) => void
  dualPageSpread: 'auto' | 'on' | 'off'
  setDualPageSpread: (v: 'auto' | 'on' | 'off') => void
}

const READING_MODES = [
  { id: 'manga-rtl' as const, label: 'RTL Manga' },
  { id: 'manga' as const, label: 'LTR Comic' },
  { id: 'webtoon' as const, label: 'Webtoon' },
  { id: 'vertical-pager' as const, label: 'Vertical' },
]

const IMAGE_SCALES = [
  { id: 'fit-screen' as const, label: 'Screen' },
  { id: 'fit-width' as const, label: 'Width' },
  { id: 'fit-height' as const, label: 'Height' },
  { id: 'original' as const, label: 'Original' },
]

const FOCUS_RING = 'focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-1 focus-visible:ring-offset-black'

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] font-black uppercase tracking-[.2em] text-white/30 mb-3">
      {children}
    </p>
  )
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      aria-label={label}
      className={cn(
        'relative flex-shrink-0 w-12 h-6 rounded-full transition-colors duration-200',
        checked ? 'bg-[var(--accent,#dc2626)]' : 'bg-white/15',
        FOCUS_RING
      )}
    >
      <span
        className="absolute top-1 w-4 h-4 bg-white rounded-full shadow-sm transition-all duration-200"
        style={{ left: checked ? 'calc(100% - 20px)' : '4px' }}
      />
    </button>
  )
}

export function ReaderSettingsSheet({
  open, onClose,
  readingMode, setReadingMode,
  imageScale, setImageScale,
  readerFilters, setReaderFilters, resetReaderFilters,
  skipReadChapters, setSkipReadChapters,
  isOnline,
  webtoonGapless, setWebtoonGapless,
  showFooter, setShowFooter,
  showPageNumber, setShowPageNumber,
  zoomLevel, setZoomLevel,
  dualPageSpread, setDualPageSpread,
}: Props) {
  const dragControls = useDragControls()
  const bodyRef = useRef<HTMLDivElement>(null)
  const touchStartYRef = useRef<number | null>(null)
  const canSwipeCloseRef = useRef(false)

  // Lock background manga scroll while Reader Settings sheet is open
  useEffect(() => {
    if (!open) return
    return acquireScrollLock()
  }, [open])

  // Close on Escape without propagating to Reader exit handler
  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [open, onClose])

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 90 || info.velocity.y > 450) {
      onClose()
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[55] bg-black/50 backdrop-blur-sm touch-none"
            onClick={onClose}
            onWheel={e => { e.preventDefault(); e.stopPropagation() }}
            onTouchMove={e => e.stopPropagation()}
            onKeyDown={e => e.stopPropagation()}
            aria-hidden="true"
          />

          <motion.div
            key="sheet"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 320 }}
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0, bottom: 0.45 }}
            onDragEnd={handleDragEnd}
            className="fixed bottom-0 left-0 right-0 z-[60] flex flex-col overflow-hidden"
            style={{
              borderRadius: '32px 32px 0 0',
              background: 'rgba(8,8,8,0.95)',
              backdropFilter: 'blur(24px)',
              WebkitBackdropFilter: 'blur(24px)',
              borderTop: '1px solid rgba(255,255,255,0.09)',
              maxHeight: '85dvh',
              isolation: 'isolate',
            }}
            role="dialog"
            aria-label="Reader settings"
            aria-modal="true"
            onClick={e => e.stopPropagation()}
            onWheel={e => e.stopPropagation()}
            onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}
          >
            {/* Drag handle + sticky header (swipe/drag down here to close) */}
            <div
              className="shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
              style={{ padding: '14px 24px 12px' }}
              onPointerDown={e => {
                if ((e.target as HTMLElement).closest('button')) return
                dragControls.start(e)
              }}
            >
              <div className="flex justify-center mb-4" aria-hidden="true">
                <div className="w-12 h-1.5 rounded-full bg-white/25" />
              </div>

              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black uppercase tracking-widest text-white/80">
                  Reader Settings
                </h2>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close settings"
                  className={cn(
                    "p-2 rounded-xl text-white/40 hover:text-white hover:bg-white/10 transition-all cursor-pointer",
                    FOCUS_RING
                  )}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable settings content (scroll contained, swipe down at top to close) */}
            <div
              ref={bodyRef}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
              style={{
                padding: '12px 24px',
                paddingBottom: 'calc(24px + env(safe-area-inset-bottom))',
              }}
              onWheel={e => e.stopPropagation()}
              onTouchStart={e => {
                const target = e.target as HTMLElement
                if (target.closest('input[type="range"]')) {
                  canSwipeCloseRef.current = false
                  return
                }
                touchStartYRef.current = e.touches[0]?.clientY ?? null
                canSwipeCloseRef.current = (bodyRef.current?.scrollTop ?? 0) <= 0
              }}
              onTouchMove={e => {
                e.stopPropagation()
                if (!canSwipeCloseRef.current || touchStartYRef.current === null) return
                const currentY = e.touches[0]?.clientY ?? touchStartYRef.current
                const deltaY = currentY - touchStartYRef.current
                if (deltaY > 85 && (bodyRef.current?.scrollTop ?? 0) <= 0) {
                  canSwipeCloseRef.current = false
                  touchStartYRef.current = null
                  onClose()
                }
              }}
              onTouchEnd={() => {
                touchStartYRef.current = null
                canSwipeCloseRef.current = false
              }}
            >

            {/* Reading Mode */}
            <div className="mb-6">
              <SectionLabel>Reading Mode</SectionLabel>
              <div
                className="flex gap-1 p-1 rounded-2xl"
                style={{ background: 'rgba(255,255,255,0.05)' }}
                role="group"
                aria-label="Reading mode"
              >
                {READING_MODES.map(({ id, label }) => (
                  <button
                    key={id}
                    onClick={() => setReadingMode(id)}
                    aria-pressed={readingMode === id}
                    className={cn(
                      'flex-1 h-11 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all',
                      readingMode === id
                        ? 'bg-[var(--accent,#dc2626)] text-white shadow-[0_0_12px_rgba(220,38,38,0.3)]'
                        : 'text-white/40 hover:text-white/60',
                      FOCUS_RING
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Page layout: single / double (LTR + RTL on desktop only) */}
            {(readingMode === 'manga' || readingMode === 'manga-rtl') && (
              <div className="mb-6">
                <SectionLabel>Page Layout</SectionLabel>
                {typeof window !== 'undefined' && window.innerWidth >= 1024 ? (
                  <>
                    <div
                      className="flex gap-1 p-1 rounded-2xl"
                      style={{ background: 'rgba(255,255,255,0.05)' }}
                      role="group"
                      aria-label="Page layout"
                    >
                      {([
                        { id: 'off' as const, label: 'Single' },
                        { id: 'auto' as const, label: 'Auto' },
                        { id: 'on' as const, label: 'Double' },
                      ] as const).map(({ id, label }) => (
                        <button
                          key={id}
                          onClick={() => setDualPageSpread(id)}
                          aria-pressed={dualPageSpread === id}
                          className={cn(
                            'flex-1 h-11 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all',
                            dualPageSpread === id
                              ? 'bg-[var(--accent,#dc2626)] text-white shadow-[0_0_12px_rgba(220,38,38,0.3)]'
                              : 'text-white/40 hover:text-white/60',
                            FOCUS_RING
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[10px] text-white/20 mt-2 px-1">Auto = double on landscape screens</p>
                  </>
                ) : (
                  <div className="px-3 py-2.5 rounded-xl border border-white/10 bg-white/5 flex items-center justify-between">
                    <span className="text-xs font-bold text-white/70">Single Page</span>
                    <span className="text-[10px] font-mono text-white/40 uppercase">Mobile Optimized</span>
                  </div>
                )}
              </div>
            )}

            {/* Zoom (paged modes only) */}
            {readingMode !== 'webtoon' && (
              <div className="mb-6">
                <SectionLabel>Zoom</SectionLabel>
                <div className="grid grid-cols-4 gap-2" role="group" aria-label="Image scale">
                  {IMAGE_SCALES.map(({ id, label }) => (
                    <button
                      key={id}
                      onClick={() => setImageScale(id)}
                      aria-pressed={imageScale === id}
                      className={cn(
                        'h-11 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all',
                        imageScale === id
                          ? 'bg-[var(--accent,#dc2626)] text-white border-transparent shadow-[0_0_12px_rgba(220,38,38,0.3)]'
                          : 'text-white/40 border-white/10 hover:text-white/60 hover:border-white/20',
                        FOCUS_RING
                      )}
                      style={imageScale !== id ? { background: 'rgba(255,255,255,0.04)' } : undefined}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Brightness */}
            <div className="mb-5">
              <SectionLabel>
                Brightness {Math.round(readerFilters.brightness * 100)}%
              </SectionLabel>
              <input
                type="range"
                min="0.3"
                max="2"
                step="0.05"
                value={readerFilters.brightness}
                onChange={e => setReaderFilters({ brightness: parseFloat(e.target.value) })}
                aria-label="Brightness"
                className="w-full h-1.5"
                style={{ accentColor: '#dc2626' }}
              />
            </div>

            {/* Contrast */}
            <div className="mb-6">
              <SectionLabel>
                Contrast {Math.round(readerFilters.contrast * 100)}%
              </SectionLabel>
              <input
                type="range"
                min="0.3"
                max="2"
                step="0.05"
                value={readerFilters.contrast}
                onChange={e => setReaderFilters({ contrast: parseFloat(e.target.value) })}
                aria-label="Contrast"
                className="w-full h-1.5"
                style={{ accentColor: '#dc2626' }}
              />
            </div>

            {/* Image filters */}
            <div className="mb-6">
              <SectionLabel>Filters</SectionLabel>
              <div className="flex gap-2 flex-wrap">
                {(['grayscale', 'invert', 'sepia'] as const).map(f => (
                  <button
                    key={f}
                    onClick={() => setReaderFilters({ [f]: !readerFilters[f] })}
                    aria-pressed={readerFilters[f]}
                    className={cn(
                      'h-10 px-4 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all',
                      readerFilters[f]
                        ? 'bg-[var(--accent,#dc2626)] text-white border-transparent'
                        : 'text-white/40 border-white/10 hover:text-white/60 hover:border-white/20',
                      FOCUS_RING
                    )}
                    style={!readerFilters[f] ? { background: 'rgba(255,255,255,0.04)' } : undefined}
                  >
                    {f}
                  </button>
                ))}
                <button
                  onClick={resetReaderFilters}
                  aria-label="Reset all filters"
                  className={cn(
                    'h-10 px-3 rounded-xl text-white/30 hover:text-white border border-white/10 hover:border-white/20 transition-all',
                    FOCUS_RING
                  )}
                  style={{ background: 'rgba(255,255,255,0.04)' }}
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Zoom level */}
            <div className="mb-6">
              <SectionLabel>Zoom {Math.round(zoomLevel * 100)}%</SectionLabel>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setZoomLevel(Math.max(0.5, parseFloat((zoomLevel - 0.1).toFixed(1))))}
                  aria-label="Zoom out"
                  className={cn('p-2.5 rounded-xl border border-white/10 text-white/50 hover:text-white hover:border-white/25 transition-all', FOCUS_RING)}
                  style={{ background: 'rgba(255,255,255,0.04)' }}
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <input
                  type="range" min="0.5" max="3" step="0.05"
                  value={zoomLevel}
                  onChange={e => setZoomLevel(parseFloat(e.target.value))}
                  aria-label="Zoom level"
                  className="flex-1 h-1.5"
                  style={{ accentColor: '#dc2626' }}
                />
                <button
                  onClick={() => setZoomLevel(Math.min(3, parseFloat((zoomLevel + 0.1).toFixed(1))))}
                  aria-label="Zoom in"
                  className={cn('p-2.5 rounded-xl border border-white/10 text-white/50 hover:text-white hover:border-white/25 transition-all', FOCUS_RING)}
                  style={{ background: 'rgba(255,255,255,0.04)' }}
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                {zoomLevel !== 1 && (
                  <button
                    onClick={() => setZoomLevel(1)}
                    aria-label="Reset zoom"
                    className={cn('p-2.5 rounded-xl border border-white/10 text-white/30 hover:text-white transition-all', FOCUS_RING)}
                    style={{ background: 'rgba(255,255,255,0.04)' }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Options */}
            <div className="mb-6">
              <SectionLabel>Options</SectionLabel>
              <div className="flex flex-col gap-2" style={{ background: 'rgba(255,255,255,0.05)', borderRadius: 16, padding: '4px 0' }}>

                {/* Webtoon gap/gapless */}
                {readingMode === 'webtoon' && (
                  <div className="flex items-center justify-between px-4 py-3">
                    <div>
                      <p className="text-xs font-bold text-white/80">Gapless mode</p>
                      <p className="text-[10px] text-white/30 mt-0.5">Remove spacing between pages</p>
                    </div>
                    <Toggle checked={webtoonGapless} onChange={() => setWebtoonGapless(!webtoonGapless)} label="Toggle gapless mode" />
                  </div>
                )}

                {/* Show footer */}
                <div className="flex items-center justify-between px-4 py-3">
                  <div>
                    <p className="text-xs font-bold text-white/80">Show page counter</p>
                    <p className="text-[10px] text-white/30 mt-0.5">Footer with prev / next chapter</p>
                  </div>
                  <Toggle checked={showFooter} onChange={() => setShowFooter(!showFooter)} label="Toggle page counter footer" />
                </div>

                {/* Show page number in header */}
                <div className="flex items-center justify-between px-4 py-3">
                  <div>
                    <p className="text-xs font-bold text-white/80">Page number in header</p>
                    <p className="text-[10px] text-white/30 mt-0.5">Show X / Y next to chapter title</p>
                  </div>
                  <Toggle checked={showPageNumber} onChange={() => setShowPageNumber(!showPageNumber)} label="Toggle page number in header" />
                </div>

                {/* Skip read chapters (online only) */}
                {isOnline && (
                  <div className="flex items-center justify-between px-4 py-3">
                    <div>
                      <p className="text-xs font-bold text-white/80">Skip read chapters</p>
                      <p className="text-[10px] text-white/30 mt-0.5">Auto-jump past already-read chapters</p>
                    </div>
                    <Toggle checked={skipReadChapters} onChange={() => setSkipReadChapters(!skipReadChapters)} label="Toggle skip read chapters" />
                  </div>
                )}
              </div>
            </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
