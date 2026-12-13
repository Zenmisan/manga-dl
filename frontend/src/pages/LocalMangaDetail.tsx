import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronLeft, Play, HardDrive, CheckCircle, Circle, CheckCheck } from 'lucide-react'
import { getLocalManga, getAllLocalManga, findLocalMangaByTitleOrFilename, getRelatedLocalArchives, loadLocalMangaIntoSession, type LocalMangaEntry, type LocalChapterMeta, type LocalMangaSession } from '../lib/localLibrary'
import { getReadChapters, markRead, markUnread, markAllRead } from '../lib/readTracking'
import { ThemedLoadingScreen } from '../components/common/ThemedLoader'
import { usePageTitle } from '../lib/usePageTitle'
import { buildNovelReadUrl } from '../lib/novelUrl'

interface CtxMenu { x: number; y: number; chapter: LocalChapterMeta }

export default function LocalMangaDetail() {
  const { localId } = useParams<{ localId: string }>()
  const navigate = useNavigate()
  const id = localId ? decodeURIComponent(localId) : ''

  const [entry, setEntry] = useState<LocalMangaEntry | null>(null)
  usePageTitle(entry ? (entry.seriesTitle || entry.title) : null)
  const [chapters, setChapters] = useState<LocalChapterMeta[]>([])
  const [readChapters, setReadChapters] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [ctxMenu, setCtxMenu] = useState<CtxMenu | null>(null)
  const ctxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!id) return
    const load = async () => {
      setLoading(true)
      let e = await getLocalManga(id)
      if (!e) {
        e = await findLocalMangaByTitleOrFilename(id)
      }
      if (!e) { setLoading(false); return }
      setEntry(e)

      // Collect chapters from ALL archives sharing the same series title
      const allEntries = await getAllLocalManga()
      const related = getRelatedLocalArchives(e, allEntries)

      const allHaveSummary = related.length > 0 && related.every(x => x.chaptersSummary && x.chaptersSummary.length > 0)

      if (allHaveSummary) {
        const merged: LocalChapterMeta[] = []
        for (const rel of related) {
          for (const ch of rel.chaptersSummary!) {
            if (!merged.some(m => m.id === ch.id || m.number === ch.number)) {
              // Use compound ID for archives other than the current one
              merged.push({ id: rel.id === id ? ch.id : `${rel.id}:${ch.id}`, number: ch.number, title: ch.title, filePath: ch.filePath })
            }
          }
        }
        setChapters(merged.sort((a, b) => a.number - b.number))
        setLoading(false)
      } else {
        if (e.type === 'novel' || e.filename.toLowerCase().endsWith('.epub')) {
          try {
            const { inspectArchive } = await import('../lib/archiveInspector')
            const inspection = await inspectArchive(e.file, e.filename)
            if (inspection.chapters && inspection.chapters.length > 0) {
              setChapters(inspection.chapters.map(c => ({ id: c.id, number: c.chapterNumber, title: c.title, filePath: c.filePath })))
              setLoading(false)
              return
            }
          } catch { /* fallback */ }
        }
        const ok = await loadLocalMangaIntoSession(e.id, undefined)
        if (ok) {
          const session = (window as unknown as Record<string, unknown>).__LOCAL_MANGA_SESSION__ as LocalMangaSession | undefined
          setChapters([...(session?.chapters || [])].sort((a, b) => a.number - b.number))
        }
        setLoading(false)
      }
    }
    load()
  }, [id])

  useEffect(() => {
    if (!id) return
    setReadChapters(getReadChapters('local', id))
  }, [id])

  useEffect(() => {
    if (!ctxMenu) return
    const close = (e: MouseEvent) => {
      if (ctxRef.current && !ctxRef.current.contains(e.target as Node)) setCtxMenu(null)
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(null)
    }
    const handleScroll = () => setCtxMenu(null)
    document.addEventListener('mousedown', close)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('scroll', handleScroll, true)
    return () => {
      document.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [ctxMenu])

  const goRead = useCallback((chapterId: string) => {
    const targetArchiveId = entry?.id || id
    if (entry?.type === 'novel' || entry?.filename.toLowerCase().endsWith('.epub')) {
      const activeCh = chapters.find(c => c.id === chapterId)
      let effectiveArchiveId = targetArchiveId
      let effectiveChapterId = chapterId
      if (chapterId.includes(':')) {
        const colonIdx = chapterId.indexOf(':')
        effectiveArchiveId = chapterId.slice(0, colonIdx)
        effectiveChapterId = chapterId.slice(colonIdx + 1)
      }
      const chTitle = activeCh?.title || (activeCh?.number ? `Chapter ${activeCh.number}` : 'Chapter 1')
      const sTitle = entry.seriesTitle || entry.title
      navigate(buildNovelReadUrl('local', effectiveArchiveId, effectiveChapterId, sTitle, chTitle))
      return
    }
    // Compound IDs (archiveId:chapterId) navigate directly to the correct archive
    if (chapterId.includes(':')) {
      navigate(`/read/local/${chapterId}`)
    } else {
      navigate(`/read/local/${targetArchiveId}:${chapterId}`)
    }
  }, [id, entry, chapters, navigate])

  const effectiveId = entry?.id || id
  const resumeChapterId = effectiveId ? (localStorage.getItem(`manga-dl-last-chapter:local:${effectiveId}`) ?? null) : null
  const resumeChapter = chapters.find(c => c.id === resumeChapterId)

  const handleMarkRead = (chapter: LocalChapterMeta) => {
    markRead('local', id, chapter.id)
    setReadChapters(prev => new Set([...prev, chapter.id]))
    setCtxMenu(null)
  }

  const handleMarkUnread = (chapter: LocalChapterMeta) => {
    markUnread('local', id, chapter.id)
    setReadChapters(prev => { const next = new Set(prev); next.delete(chapter.id); return next })
    setCtxMenu(null)
  }

  const handleMarkAllRead = () => {
    const allIds = chapters.map(c => c.id)
    markAllRead('local', id, allIds)
    setReadChapters(new Set(allIds))
  }

  const readCount = chapters.filter(c => readChapters.has(c.id)).length

  if (loading) return <ThemedLoadingScreen message="Loading chapters…" fullScreen={false} />

  if (!entry) {
    return (
      <div style={{ padding: 40, textAlign: 'center' }}>
        <p style={{ color: 'var(--muted2)', fontSize: 14 }}>Manga not found in local library.</p>
        <button onClick={() => navigate(-1)} style={{ marginTop: 16, padding: '8px 16px', borderRadius: 10, background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--fg)', cursor: 'pointer', fontSize: 13 }}>Go Back</button>
      </div>
    )
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ maxWidth: 720, margin: '0 auto', padding: '16px 16px 80px', position: 'relative' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24 }}>
        <button
          onClick={() => navigate(-1)}
          aria-label="Back"
          style={{ padding: 8, borderRadius: 10, background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--muted2)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
        >
          <ChevronLeft style={{ width: 18, height: 18 }} />
        </button>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <HardDrive style={{ width: 13, height: 13, color: 'var(--accent)', flexShrink: 0 }} />
            <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--accent)' }}>
              {entry.type === 'novel' || entry.filename.toLowerCase().endsWith('.epub') ? 'Local Novel' : 'Local Upload'}
            </span>
          </div>
          <h1 style={{ fontFamily: "var(--font-title, 'PT Serif', Georgia, serif)", fontSize: 18, fontWeight: 700, color: 'var(--fg)', margin: '2px 0 0', lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {entry.seriesTitle || entry.title}
          </h1>
        </div>
      </div>

      {/* Continue / Start button */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        <button
          onClick={() => goRead(resumeChapter?.id || chapters[0]?.id || '')}
          disabled={chapters.length === 0}
          style={{
            flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            padding: '12px 20px', borderRadius: 12, background: 'var(--accent)', color: '#fff',
            border: 'none', cursor: chapters.length === 0 ? 'not-allowed' : 'pointer',
            fontSize: 13, fontWeight: 800, letterSpacing: '0.03em',
            opacity: chapters.length === 0 ? 0.5 : 1,
          }}
        >
          <Play style={{ width: 14, height: 14, fill: 'currentColor' }} />
          {resumeChapter ? `Continue ${resumeChapter.number ? `Ch. ${resumeChapter.number}` : (resumeChapter.title || `Ch. ${resumeChapter.number}`)}` : 'Start Reading'}
        </button>
        {readCount < chapters.length && (
          <button
            onClick={handleMarkAllRead}
            title="Mark all as read"
            style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--muted2)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <CheckCheck style={{ width: 16, height: 16 }} />
          </button>
        )}
      </div>

      {/* Stats row */}
      <div style={{ display: 'flex', gap: 16, marginBottom: 20, padding: '10px 14px', borderRadius: 12, background: 'var(--surface)', border: '1px solid var(--border)' }}>
        <span style={{ fontSize: 12, color: 'var(--muted2)' }}>
          <span style={{ fontWeight: 800, color: 'var(--fg)' }}>{chapters.length}</span> chapters
        </span>
        <span style={{ fontSize: 12, color: 'var(--muted2)' }}>
          <span style={{ fontWeight: 800, color: 'var(--fg)' }}>{readCount}</span> read
        </span>
        {readCount > 0 && chapters.length > 0 && (
          <span style={{ fontSize: 12, color: 'var(--muted2)' }}>
            <span style={{ fontWeight: 800, color: 'var(--accent)' }}>{Math.round((readCount / chapters.length) * 100)}%</span> complete
          </span>
        )}
      </div>

      {/* Chapter list */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {chapters.length === 0 && (
          <p style={{ textAlign: 'center', color: 'var(--muted2)', fontSize: 13, padding: '32px 0' }}>No chapters found.</p>
        )}
        {chapters.map((ch) => {
          const isRead = readChapters.has(ch.id)
          return (
            <div
              key={ch.id}
              onClick={() => goRead(ch.id)}
              onContextMenu={(e) => {
                e.preventDefault()
                const x = Math.min(e.clientX, window.innerWidth - 180)
                const y = Math.min(e.clientY, window.innerHeight - 150)
                setCtxMenu({ x, y, chapter: ch })
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goRead(ch.id) } }}
              style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: '11px 14px', borderRadius: 10, cursor: 'pointer',
                background: 'transparent',
                transition: 'background 0.1s',
                userSelect: 'none',
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--surface)' }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'transparent' }}
            >
              {isRead
                ? <CheckCircle style={{ width: 16, height: 16, color: 'var(--muted3)', flexShrink: 0 }} />
                : <Circle style={{ width: 16, height: 16, color: 'var(--accent)', flexShrink: 0 }} />
              }
              <div style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: isRead ? 'var(--muted2)' : 'var(--fg)' }}>
                  {ch.title || `Chapter ${ch.number}`}
                </span>
              </div>
              {ch.id === resumeChapterId && (
                <span style={{ fontSize: 9, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.08em', background: 'rgba(220,38,38,0.12)', color: 'var(--accent)', border: '1px solid rgba(220,38,38,0.25)', padding: '2px 7px', borderRadius: 6, flexShrink: 0 }}>
                  Last read
                </span>
              )}
            </div>
          )
        })}
      </div>

      {/* Right-click context menu */}
      <AnimatePresence>
        {ctxMenu && (
          <motion.div
            ref={ctxRef}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.1 }}
            style={{
              position: 'fixed',
              top: ctxMenu.y,
              left: ctxMenu.x,
              zIndex: 9999,
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
              overflow: 'hidden',
              minWidth: 160,
            }}
          >
            {readChapters.has(ctxMenu.chapter.id) ? (
              <button
                onClick={() => handleMarkUnread(ctxMenu.chapter)}
                style={{ width: '100%', padding: '10px 14px', background: 'transparent', border: 'none', color: 'var(--fg)', cursor: 'pointer', fontSize: 13, fontWeight: 600, textAlign: 'left', display: 'flex', alignItems: 'center', gap: 8 }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--surface2)' }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'transparent' }}
              >
                <Circle style={{ width: 14, height: 14, color: 'var(--accent)' }} />
                Mark as unread
              </button>
            ) : (
              <button
                onClick={() => handleMarkRead(ctxMenu.chapter)}
                style={{ width: '100%', padding: '10px 14px', background: 'transparent', border: 'none', color: 'var(--fg)', cursor: 'pointer', fontSize: 13, fontWeight: 600, textAlign: 'left', display: 'flex', alignItems: 'center', gap: 8 }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--surface2)' }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'transparent' }}
              >
                <CheckCircle style={{ width: 14, height: 14, color: 'var(--muted3)' }} />
                Mark as read
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
