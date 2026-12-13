import React, { useRef, useCallback, Suspense, useEffect, useState } from 'react'
import {
  Library, Search, Globe, BarChart2, Clock, Bell,
  Download, Settings, PanelLeftClose, PanelLeftOpen, LogOut, LogIn, MonitorDown, MoreHorizontal,
} from 'lucide-react'
import { usePwaInstall } from './hooks/usePwaInstall'
import { useOnlineStatus } from './hooks/useOnlineStatus'
import { Routes, Route, Link, useLocation, Navigate } from 'react-router-dom'
import { motion, AnimatePresence, MotionConfig } from 'framer-motion'
import { useToast } from './components/common/Toast'
import { cn } from './lib/utils'
import { useAppStore } from './lib/store'
import { useAuthSession, useThemeEffects, useAppLock, useBackgroundSync, useAndroidBackButton } from './hooks/useAppSetup'
import LandingPage from './pages/Landing'
import Dashboard from './pages/Dashboard'
import SplashScreen from './components/SplashScreen'
import { Titlebar } from './components/Titlebar'
import { RawStaticViewer } from './components/RawStaticViewer'

// Lazy-loaded routes for code splitting and instant initial bundle
const MorePage = React.lazy(() => import('./pages/More'))
const NotificationsPage = React.lazy(() => import('./pages/Notifications'))
const SearchPage = React.lazy(() => import('./pages/Search'))
const DownloadsPage = React.lazy(() => import('./pages/Downloads'))
const SettingsLayout = React.lazy(() => import('./pages/Settings'))
const SettingsGeneral = React.lazy(() => import('./pages/Settings/General'))
const SettingsReader = React.lazy(() => import('./pages/Settings/Reader'))
const SettingsLibrary = React.lazy(() => import('./pages/Settings/Library'))
const SettingsTrackers = React.lazy(() => import('./pages/Settings/Trackers'))
const SettingsSystem = React.lazy(() => import('./pages/Settings/System'))
const SettingsProfile = React.lazy(() => import('./pages/Settings/Profile'))
const StatsPage = React.lazy(() => import('./pages/Stats'))
const MangaDetail = React.lazy(() => import('./pages/MangaDetail'))
const Reader = React.lazy(() => import('./pages/Reader'))
const NovelReader = React.lazy(() => import('./pages/NovelReader'))
const SourcesPage = React.lazy(() => import('./pages/Sources'))
const DownloadHub = React.lazy(() => import('./pages/DownloadHub'))
const LoginPage = React.lazy(() => import('./pages/Login'))
const RegisterPage = React.lazy(() => import('./pages/Register'))
const ForgotPasswordPage = React.lazy(() => import('./pages/ForgotPassword'))
const TermsPage = React.lazy(() => import('./pages/Terms'))
const HelpPage = React.lazy(() => import('./pages/Help'))
const BrowsePage = React.lazy(() => import('./pages/Browse'))
const HistoryPage = React.lazy(() => import('./pages/History'))
const UpdatesPage = React.lazy(() => import('./pages/Updates'))
const OnboardingPage = React.lazy(() => import('./pages/Onboarding'))
const ProfilePage = React.lazy(() => import('./pages/Profile'))
const ImportGuide = React.lazy(() => import('./pages/ImportGuide'))
const LocalMangaDetail = React.lazy(() => import('./pages/LocalMangaDetail'))
import { ThemedLoadingScreen } from './components/common/ThemedLoader'
import AppTour from './components/common/AppTour'
import type { Session } from '@supabase/supabase-js'

function PageLoader() {
  return <ThemedLoadingScreen fullScreen={false} message="Loading Page..." />
}

function useGlobalNotifications() {
  const wsRef = useRef<WebSocket | null>(null)

  useEffect(() => {
    // Only connect to the local backend download queue WebSocket in Tauri desktop mode;
    // the web PWA runs downloads client-side and Firebase Hosting does not proxy /api/downloads/ws.
    const isTauri = typeof window !== 'undefined' && !!(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__
    if (!isTauri || !('Notification' in window)) return

    const notificationsEnabled = localStorage.getItem('notifications-enabled') === 'true'
    if (!notificationsEnabled) return

    let destroyed = false
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null

    const connect = async () => {
      if (destroyed) return
      const apiBase = 'http://127.0.0.1:8000/api'
      const apiKey = localStorage.getItem('manga-api-key') || ''
      const wsBase = apiBase.replace(/^https?/, 'ws').replace('/api', '') + '/api/downloads/ws'
      const params = new URLSearchParams()
      if (apiKey) params.set('api_key', apiKey)
      const { supabase } = await import('./lib/supabase')
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.access_token) params.set('token', session.access_token)
      if (destroyed) return
      const ws = new WebSocket(`${wsBase}?${params.toString()}`)
      wsRef.current = ws

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data)
          if (data.type === 'queued' && Notification.permission === 'granted') {
            new Notification('New chapter queued', {
              body: `${data.download.manga_title} — ${data.download.chapter_title}`,
              icon: '/icon.png',
              silent: true,
            })
          }
        } catch (e) {
          console.error('Failed to parse WebSocket message:', e)
        }
      }

      ws.onclose = () => {
        if (!destroyed) {
          reconnectTimer = setTimeout(connect, 10_000)
        }
      }
    }

    connect().catch(console.error)
    return () => {
      destroyed = true
      if (reconnectTimer) clearTimeout(reconnectTimer)
      wsRef.current?.close()
    }
  }, [])
}

const RESERVED_ROUTES = new Set([
  '',
  'r',
  'more',
  'notifications',
  'search',
  'browse',
  'stats',
  'sources',
  'download',
  'downloads',
  'settings',
  'manga',
  'read',
  'local',
  'login',
  'register',
  'forgot-password',
  'terms',
  'help',
  'guide',
  'import-guide',
  'history',
  'updates',
  'onboarding',
  'profile',
  'u',
  'user',
  'api',
])

function isPublicProfilePath(pathname: string): boolean {
  if (
    pathname === '/profile' ||
    pathname.startsWith('/profile/') ||
    pathname.startsWith('/u/') ||
    pathname.startsWith('/user/')
  ) {
    return true
  }
  const segments = pathname.split('/').filter(Boolean)
  if (segments.length === 1) {
    const seg = segments[0].toLowerCase().replace(/^@/, '')
    if (!RESERVED_ROUTES.has(seg)) {
      return true
    }
  }
  return false
}

// ── Nav config ───────────────────────────────────────────────
const SIDEBAR_ITEMS = [
  { icon: Library,   label: 'Library',       path: '/r' },
  { icon: Search,    label: 'Search',        path: '/search' },
  { icon: Globe,     label: 'Sources',       path: '/sources' },
  { icon: Bell,      label: 'Notifications', path: '/notifications' },
  { icon: Clock,     label: 'History',       path: '/history' },
  { icon: BarChart2, label: 'Stats',         path: '/stats' },
  { icon: Download,  label: 'Downloads',     path: '/downloads' },
  { icon: Settings,  label: 'Settings',      path: '/settings' },
]

// ── Sidebar ──────────────────────────────────────────────────
function Sidebar({ session, onSignOut, isTauri }: {
  session: Session | null
  onSignOut: () => void
  isTauri: boolean
}) {
  const location = useLocation()
  const [isCollapsed, setIsCollapsed] = React.useState<boolean>(() => {
    return localStorage.getItem('manga-dl-sidebar-collapsed') === 'true'
  })
  const { canInstall, triggerInstall } = usePwaInstall()
  const { extensionUpdateCount } = useAppStore()

  const toggleCollapse = () => {
    setIsCollapsed(prev => {
      const next = !prev
      localStorage.setItem('manga-dl-sidebar-collapsed', String(next))
      return next
    })
  }

  return (
    <aside
      className={cn(
        'hidden md:flex flex-col shrink-0 border-r border-black/10 dark:border-white/10 sticky z-50 bg-[var(--sidebar-bg)] backdrop-blur-2xl transition-all duration-300',
        isCollapsed ? 'w-[68px]' : 'w-[232px]',
        isTauri ? 'top-8 h-[calc(100vh-2rem)]' : 'top-0 h-screen'
      )}
    >
      {/* Stitch Kinetic Logo & Collapse Toggle */}
      <div className={cn('flex border-b border-black/5 dark:border-white/5 relative transition-all', isCollapsed ? 'flex-col items-center gap-2 py-4 px-2' : 'flex-row items-center justify-between py-4 px-3.5')}>
        <Link to="/r" className="flex items-center gap-3 group shrink-0 min-w-0" title="manga-dl">
          <div className="w-10 h-10 rounded-xl bg-red-600/10 border border-red-500/20 flex items-center justify-center p-1.5 shrink-0 group-hover:border-red-500/40 transition-colors shadow-sm aspect-square">
            <img src="/Manga-dl1.png" alt="manga-dl" className="w-full h-full object-contain shrink-0" />
          </div>
        </Link>

        <button
          onClick={toggleCollapse}
          className="p-1.5 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-all shrink-0 flex items-center justify-center"
          title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
        >
          {isCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Nav items */}
      <nav className="flex flex-col gap-1 px-2.5 flex-1 overflow-y-auto pt-3">
        {SIDEBAR_ITEMS.map((item) => {
          const active = location.pathname === item.path ||
            (item.path === '/settings' && location.pathname.startsWith('/settings'))
          const tourId = item.path === '/r' ? 'library'
            : item.path === '/search' ? 'search'
            : item.path === '/sources' ? 'sources'
            : item.path === '/downloads' ? 'downloads'
            : undefined
          return (
            <Link
              key={item.path}
              to={item.path}
              data-tour={tourId}
              title={isCollapsed ? item.label : undefined}
              className={cn(
                'flex items-center rounded-xl text-xs font-extrabold transition-all',
                isCollapsed ? 'justify-center p-3' : 'gap-3 px-3.5 py-2.5',
                active
                  ? 'bg-red-600/10 border border-red-500/20 text-red-500 shadow-[0_0_12px_rgba(220,38,38,0.15)]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5'
              )}
            >
              <div className="relative shrink-0">
                <item.icon className="w-4 h-4" />
                {item.path === '/sources' && extensionUpdateCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-[3px] rounded-full bg-red-500 text-white text-[9px] font-black flex items-center justify-center leading-none">
                    {extensionUpdateCount > 9 ? '9+' : extensionUpdateCount}
                  </span>
                )}
              </div>
              {!isCollapsed && <span>{item.label}</span>}
            </Link>
          )
        })}
      </nav>

      {/* Bottom — Help, GitHub, User Profile & Sign Out */}
      <div className="p-2.5 space-y-2 border-t border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02]">
        {!isCollapsed && (
          <div className="flex items-center justify-between px-2 text-[11px] font-bold text-zinc-500">
            <Link to="/help" className="hover:text-zinc-900 dark:hover:text-zinc-300 transition-colors">Help</Link>
            <a href="https://github.com/Zenmisan/manga-dl" target="_blank" rel="noreferrer" className="hover:text-zinc-900 dark:hover:text-zinc-300 transition-colors">GitHub</a>
          </div>
        )}

        {canInstall && (
          <button
            onClick={triggerInstall}
            aria-label="Install manga-dl app"
            title={isCollapsed ? 'Install App' : undefined}
            className={cn(
              'rounded-xl text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/8 border border-black/10 dark:border-white/10 hover:border-black/20 dark:hover:border-white/20 transition-all flex items-center gap-2',
              isCollapsed ? 'p-2 justify-center mb-1' : 'w-full px-3 py-2 mb-1'
            )}
          >
            <MonitorDown className="w-4 h-4 text-red-500 dark:text-red-400 shrink-0" />
            {!isCollapsed && <span>Install App</span>}
          </button>
        )}

        {session ? (
          <div className={cn('pt-1', isCollapsed ? 'flex flex-col items-center gap-2' : 'space-y-1')}>
            {(() => {
              const ownUsername = (typeof localStorage !== 'undefined' ? localStorage.getItem('manga-username') : null) || session.user.user_metadata?.user_name || session.user.user_metadata?.username || session.user.email?.split('@')[0]
              const profileLink = ownUsername ? `/${ownUsername}` : '/profile/me'
              return (
                <Link
                  to={profileLink}
                  title={isCollapsed ? (ownUsername || session.user.email?.split('@')[0]) : undefined}
                  className={cn(
                    'flex items-center rounded-xl bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 text-zinc-900 dark:text-white transition-all text-xs font-bold',
                    isCollapsed ? 'p-2 justify-center' : 'gap-2.5 px-3 py-2'
                  )}
                >
                  <span className="w-6 h-6 rounded-full bg-red-600 flex items-center justify-center text-[10px] font-black text-white shrink-0">
                    {session.user.email?.[0]?.toUpperCase() ?? '?'}
                  </span>
                  {!isCollapsed && <span className="truncate">{ownUsername || session.user.email?.split('@')[0]}</span>}
                </Link>
              )
            })()}
            <button
              onClick={onSignOut}
              title={isCollapsed ? 'Sign out' : undefined}
              className={cn(
                'rounded-xl text-xs font-bold text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-all',
                isCollapsed ? 'p-2 flex items-center justify-center' : 'w-full text-left px-3 py-1.5'
              )}
            >
              {isCollapsed ? <LogOut className="w-4 h-4 text-red-500 dark:text-red-400" /> : 'Sign out'}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-1 pt-1">
            <Link
              to="/login"
              title={isCollapsed ? 'Sign In' : undefined}
              className={cn(
                'rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center',
                isCollapsed ? 'p-2' : 'w-full text-center py-2'
              )}
            >
              {isCollapsed ? <LogIn className="w-4 h-4" /> : 'Sign In'}
            </Link>
          </div>
        )}
      </div>
    </aside>
  )
}

// ── Bottom Nav ───────────────────────────────────────────────
function BottomNav() {
  const location = useLocation()
  const { extensionUpdateCount } = useAppStore()

  const navItems = [
    { icon: Library,  label: 'Library',   path: '/r' },
    { icon: Search,   label: 'Search',    path: '/search' },
    { icon: Globe,    label: 'Sources',   path: '/sources' },
    { icon: Download, label: 'Downloads', path: '/downloads' },
    { icon: MoreHorizontal, label: 'More', path: '/more' },
  ]

  return (
    <nav
      className="md:hidden fixed bottom-0 left-0 right-0 z-50 flex"
      style={{
        background: `color-mix(in srgb, var(--bg) 88%, transparent)`,
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderTop: '1px solid var(--border)',
        padding: '8px 8px calc(8px + env(safe-area-inset-bottom))',
      }}
    >
      {navItems.map((item) => {
        const active = location.pathname === item.path ||
          (item.path === '/more' && location.pathname.startsWith('/settings'))
        const tourId = item.path === '/r' ? 'library'
          : item.path === '/search' ? 'search'
          : item.path === '/sources' ? 'sources'
          : item.path === '/downloads' ? 'downloads'
          : undefined
        return (
          <Link
            key={item.label}
            to={item.path}
            data-tour={tourId}
            className="flex flex-col items-center gap-0.5 flex-1 py-1 relative"
            style={{ color: active ? 'var(--accent-light)' : 'var(--muted3)' }}
          >
            <div className="relative">
              <item.icon className="w-[22px] h-[22px]" />
              {item.path === '/sources' && extensionUpdateCount > 0 && (
                <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-red-500" />
              )}
            </div>
            <span className="text-[10px] font-black">{item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}

// ── Offline Status Effect ─────────────────────────────────────
function OfflineStatusEffect() {
  const isOnline = useOnlineStatus()
  const { show, dismiss } = useToast()
  const offlineId = useRef<string | null>(null)
  const prevOnline = useRef<boolean | null>(null)

  useEffect(() => {
    if (prevOnline.current === null) {
      prevOnline.current = isOnline
      if (!isOnline) {
        offlineId.current = show('Offline - downloaded chapters still available', 'warning', 0)
      }
      return
    }
    if (!isOnline && prevOnline.current) {
      offlineId.current = show('Offline - downloaded chapters still available', 'warning', 0)
    } else if (isOnline && !prevOnline.current) {
      if (offlineId.current) { dismiss(offlineId.current); offlineId.current = null }
      show('Back online', 'success', 3000)
    }
    prevOnline.current = isOnline
  }, [isOnline, show, dismiss])

  return null
}

// ── App ──────────────────────────────────────────────────────
function App() {
  const location = useLocation()
  const [showSplash, setShowSplash] = React.useState(() => {
    if (typeof sessionStorage === 'undefined') return false
    if (sessionStorage.getItem('splash-shown')) return false
    sessionStorage.setItem('splash-shown', '1')
    return true
  })
  const handleSplashDone = useCallback(() => setShowSplash(false), [])

  const { session, loadingSession, handleSignOut } = useAuthSession()
  useThemeEffects()
  const { locked, setLocked } = useAppLock()
  useBackgroundSync()
  useGlobalNotifications()
  useAndroidBackButton()
  const [showTour, setShowTour] = useState(() => localStorage.getItem('first_launch_tour') === '1')

  if (location.pathname === '/sitemap.xml' || location.pathname === '/robots.txt') {
    return <RawStaticViewer path={location.pathname} />
  }

  if (locked) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-6 z-[9999]" style={{ background: 'var(--bg)' }}>
        <div className="w-20 h-20 rounded-3xl flex items-center justify-center" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
          <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" style={{ color: 'var(--muted3)' }}>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
        </div>
        <p className="text-sm font-black uppercase tracking-widest" style={{ color: 'var(--muted3)' }}>App Locked</p>
        <button
          onClick={async () => {
            try {
              const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
              await BiometricAuth.authenticate({ reason: 'Unlock manga-dl', cancelTitle: 'Cancel' })
              setLocked(false)
            } catch { /* non-fatal */ }
          }}
          className="btn-secondary px-6 py-3 rounded-2xl"
        >
          Unlock
        </button>
      </div>
    )
  }

  if (loadingSession && !isPublicProfilePath(location.pathname)) {
    return <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--bg)' }}>
      <div className="w-8 h-8 border-2 border-red-500/30 border-t-red-500 rounded-full animate-spin" />
    </div>
  }

  const isTauri = !!(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__
  const isCapacitor = !!(window as unknown as Record<string, { isNativePlatform?: () => boolean }>).Capacitor?.isNativePlatform?.()
  const isNative = isTauri || isCapacitor

  if (location.pathname === '/' && (isNative || session)) {
    return <Navigate to="/r" replace />
  }

  const isPublicRoute =
    ['/', '/login', '/register', '/forgot-password', '/terms', '/help', '/onboarding', '/guide/import', '/import-guide'].includes(location.pathname) ||
    isPublicProfilePath(location.pathname)

  if (!isPublicRoute && !localStorage.getItem('onboarded')) {
    return <Navigate to={`/onboarding?redirect=${encodeURIComponent(location.pathname)}`} replace />
  }

  const noShell = ['/', '/login', '/register', '/forgot-password', '/terms', '/onboarding'].includes(location.pathname)
  const isReader = location.pathname.startsWith('/read/')

  if (noShell) {
    return (
      <MotionConfig reducedMotion="user">
      <div className="flex flex-col min-h-screen overflow-hidden" style={{ background: 'var(--bg)' }}>
        {isTauri && <Titlebar />}
        <div className="flex-1 overflow-auto">
          <AnimatePresence mode="sync">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.08 }}
            >
              <Suspense fallback={<PageLoader />}>
                <Routes location={location}>
                  <Route path="/" element={<LandingPage />} />
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                  <Route path="/terms" element={<TermsPage />} />
                  <Route path="/onboarding" element={<OnboardingPage />} />
                </Routes>
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
      </MotionConfig>
    )
  }

  if (showSplash) return <SplashScreen onDone={handleSplashDone} />

  return (
    <MotionConfig reducedMotion="user">
    <div className="flex min-h-screen" style={{ background: 'var(--bg)', color: 'var(--fg)' }}>
      {isTauri && <Titlebar />}

      <OfflineStatusEffect />
      {!isReader && <Sidebar session={session} onSignOut={handleSignOut} isTauri={isTauri} />}

      {/* Main content */}
      <main className={cn('flex-1 min-w-0 overflow-x-hidden', !isReader && 'pb-[76px] md:pb-0')}>
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.08 }}
            className="h-full"
          >
            <Suspense fallback={<PageLoader />}>
              <Routes location={location}>
                <Route path="/r" element={<Dashboard />} />
                <Route path="/more" element={<MorePage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/search" element={<SearchPage />} />
                <Route path="/browse" element={<Navigate to="/browse/popular" replace />} />
                <Route path="/browse/:category" element={<BrowsePage />} />
                <Route path="/browse/source/:sourceId" element={<BrowsePage />} />
                <Route path="/stats" element={<StatsPage />} />
                <Route path="/sources" element={<SourcesPage />} />
                <Route path="/download" element={<DownloadHub />} />
                <Route path="/downloads" element={<DownloadsPage />} />
                <Route path="/settings" element={<SettingsLayout />}>
                  <Route index element={<Navigate to="profile" replace />} />
                  <Route path="profile" element={<SettingsProfile />} />
                  <Route path="general" element={<SettingsGeneral />} />
                  <Route path="reader" element={<SettingsReader />} />
                  <Route path="library" element={<SettingsLibrary />} />
                  <Route path="trackers" element={<SettingsTrackers />} />
                  <Route path="system" element={<SettingsSystem />} />
                </Route>
                <Route path="/manga/:provider/*" element={<MangaDetail />} />
                <Route path="/read/:mangaTitle/:filename" element={<Reader />} />
                <Route path="/read/novel/:provider/:novelId/:chapterId" element={<NovelReader />} />
                <Route path="/local/:localId" element={<LocalMangaDetail />} />
                <Route path="/help" element={<HelpPage />} />
                <Route path="/guide/import" element={<ImportGuide />} />
                <Route path="/import-guide" element={<ImportGuide />} />
                <Route path="/history" element={<HistoryPage />} />
                <Route path="/updates" element={<UpdatesPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/profile/:userId" element={<ProfilePage />} />
                <Route path="/u/:userId" element={<ProfilePage />} />
                <Route path="/user/:userId" element={<ProfilePage />} />
                <Route path="/:username" element={<ProfilePage />} />
                <Route path="*" element={<Navigate to="/r" replace />} />
              </Routes>
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Mobile bottom nav — hidden in reader */}
      {!isReader && <BottomNav />}

      {/* First-launch walkthrough tour */}
      {showTour && <AppTour onDone={() => setShowTour(false)} />}
    </div>
    </MotionConfig>
  )
}

export default App
