import { useState, useEffect } from 'react'
import { Capacitor } from '@capacitor/core'
import { Moon, Sun, Smartphone, Check, Eye, EyeOff, Link2, Key, Bell, BellOff, Palette, Plug, Trash2, BellRing, ShieldCheck, FolderOpen, FolderCheck } from 'lucide-react'
import { ThemedSpinner } from '../../components/common/ThemedLoader'
import { useToast } from '../../components/common/Toast'
import { motion } from 'framer-motion'
import { useAppStore } from '../../lib/store'
import type { AccentColor } from '../../lib/store'
import api, { resolveBaseURL, normalizeApiUrl } from '../../lib/api'
import { clearImageAndReadingCaches } from '../../lib/storageManager'
import {
  detectLocalDownloadEnvironment,
  getLocalConcurrentDownloadsSetting,
  setLocalConcurrentDownloadsSetting,
  type LocalDownloadEnvInfo,
} from '../../lib/downloadConcurrency'
import {
  isFileSystemAccessSupported,
  getSavedDirectoryHandle,
  saveDirectoryHandle,
  clearSavedDirectoryHandle,
} from '../../lib/directoryPicker'

const SECTION: React.CSSProperties = { padding: '22px 20px', marginBottom: 14 }
const ROW: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '14px 0', borderTop: '1px solid var(--border)', minHeight: 52 }
const INPUT_STYLE: React.CSSProperties = { width: '100%', padding: '11px 14px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface-hover)', fontSize: 13, color: 'var(--fg)', outline: 'none', boxSizing: 'border-box', transition: 'border-color 0.15s, box-shadow 0.15s' }

function CardLabel({ icon: Icon, title }: { icon: React.ElementType; title: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
      <div style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--surface-hover)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon style={{ width: 14, height: 14, color: 'var(--accent)' }} />
      </div>
      <span style={{ fontSize: 11, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--muted2)' }}>{title}</span>
    </div>
  )
}

function Toggle({ on, onToggle, disabled }: { on: boolean; onToggle: () => void; disabled?: boolean }) {
  return (
    <button role="switch" aria-checked={on} onClick={onToggle} disabled={disabled}
      style={{ width: 48, height: 24, borderRadius: 999, background: on ? 'var(--accent)' : 'var(--surface-hover)', border: 'none', position: 'relative', cursor: disabled ? 'not-allowed' : 'pointer', flexShrink: 0, opacity: disabled ? 0.4 : 1, transition: 'background 0.2s' }}
    >
      <span style={{ position: 'absolute', top: 4, width: 16, height: 16, borderRadius: 999, background: '#fff', left: on ? 28 : 4, transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.35)' }} />
    </button>
  )
}

const ACCENTS: { id: AccentColor; color: string }[] = [
  { id: 'red',    color: '#dc2626' },
  { id: 'blue',   color: '#2563eb' },
  { id: 'purple', color: '#7c3aed' },
  { id: 'green',  color: '#16a34a' },
  { id: 'orange', color: '#ea580c' },
  { id: 'pink',   color: '#db2777' },
]

const ease = [0.16, 1, 0.3, 1] as const

export default function GeneralSettings() {
  const { show, confirm } = useToast()
  const {
    theme, setTheme, amoledBlack, setAmoledBlack, accent, setAccent,
    incognitoMode, setIncognitoMode, hapticFeedback, setHapticFeedback,
    appLockEnabled, setAppLockEnabled, syncWifiOnly, setSyncWifiOnly,
  } = useAppStore()

  const modeActive = (mode: 'dark' | 'light' | 'amoled') => {
    if (mode === 'amoled') return theme === 'dark' && amoledBlack
    if (mode === 'dark') return theme === 'dark' && !amoledBlack
    return theme === 'light'
  }
  const setMode = (mode: 'dark' | 'light' | 'amoled') => {
    if (mode === 'amoled') { setTheme('dark'); setAmoledBlack(true) }
    else if (mode === 'dark') { setTheme('dark'); setAmoledBlack(false) }
    else { setTheme('light'); setAmoledBlack(false) }
  }

  const [apiKey, setApiKey] = useState(localStorage.getItem('manga-api-key') || '')
  const [backendUrl, setBackendUrl] = useState(localStorage.getItem('manga-backend-url') || '')
  const [showKey, setShowKey] = useState(false)
  const [saving, setSaving] = useState(false)
  const [connStatus, setConnStatus] = useState<{ type: 'ok' | 'error'; msg: string } | null>(null)
  const [clearingCache, setClearingCache] = useState(false)
  const [cacheClearedSuccess, setCacheClearedSuccess] = useState(false)
  const [downloadEnv] = useState<LocalDownloadEnvInfo>(() => detectLocalDownloadEnvironment())
  const [localConcurrency, setLocalConcurrency] = useState<number>(() => getLocalConcurrentDownloadsSetting())
  const [localDirName, setLocalDirName] = useState<string | null>(null)
  const isFsSupported = isFileSystemAccessSupported()

  useEffect(() => {
    if (isFsSupported) {
      getSavedDirectoryHandle().then(handle => {
        if (handle) setLocalDirName(handle.name)
      }).catch(() => {})
    }
  }, [isFsSupported])

  const handlePickDirectory = async () => {
    try {
      if ('showDirectoryPicker' in window) {
        const handle = await (window as any).showDirectoryPicker({ mode: 'readwrite' })
        if (handle) {
          await saveDirectoryHandle(handle)
          setLocalDirName(handle.name)
        }
      }
    } catch {
      // User cancelled
    }
  }

  const handleClearDirectory = async () => {
    await clearSavedDirectoryHandle()
    setLocalDirName(null)
  }

  const handleSetConcurrency = (val: number) => {
    setLocalConcurrency(val)
    setLocalConcurrentDownloadsSetting(val)
  }

  const handleClearImageCache = async () => {
    const ok = await confirm({
      title: 'Clear Image Cache',
      message: 'Clear temporary image & reading cache? This frees up space used by cached pages without affecting your library or history.',
      confirmLabel: 'Clear Cache',
      danger: true,
    })
    if (!ok) return
    setClearingCache(true)
    try {
      await clearImageAndReadingCaches()
      setCacheClearedSuccess(true)
      show('Image & reading cache cleared.', 'success')
      setTimeout(() => setCacheClearedSuccess(false), 3000)
    } catch (err) {
      show('Failed to clear cache: ' + String(err), 'error')
    } finally {
      setClearingCache(false)
    }
  }

  const testConnection = async (urlOverride?: string, keyOverride?: string) => {
    const rawUrl = urlOverride ?? backendUrl
    const key = keyOverride ?? apiKey
    setSaving(true); setConnStatus(null)
    const base = rawUrl.trim() ? normalizeApiUrl(rawUrl) : resolveBaseURL()
    try {
      const controller = new AbortController()
      const tid = setTimeout(() => controller.abort(), 10000)
      const res = await fetch(`${base}/sources/builtins`, {
        signal: controller.signal,
        headers: key ? { 'X-API-Key': key } : {},
      })
      clearTimeout(tid)

      if (res.ok) {
        setConnStatus({ type: 'ok', msg: 'Backend connected and verified!' })
      } else if (res.status === 403) {
        setConnStatus({ type: 'error', msg: 'Connected to server, but API key was rejected (403).' })
      } else if (res.status === 404) {
        const rootHealth = await fetch(`${base.replace(/\/api$/, '')}/health`).catch(() => null)
        if (rootHealth && rootHealth.ok) {
          setConnStatus({ type: 'ok', msg: 'Backend reachable! (Health check passed)' })
        } else {
          setConnStatus({ type: 'error', msg: `Server responded with 404 at ${base}.` })
        }
      } else if (res.status === 400) {
        setConnStatus({ type: 'error', msg: 'CORS or bad request (400).' })
      } else {
        setConnStatus({ type: 'error', msg: `Backend returned ${res.status}.` })
      }
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError'
      const isLocal = /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(rawUrl)
      if (isTimeout) {
        setConnStatus({ type: 'error', msg: 'Backend slow to respond (cold start). Please retry.' })
      } else if (isLocal) {
        setConnStatus({
          type: 'error',
          msg: `Local backend server unreachable at ${base}. Make sure your local server is running (e.g. uvicorn app.main:app --port 8000).`
        })
      } else {
        setConnStatus({ type: 'error', msg: `Backend unreachable or CORS blocked at ${base}.` })
      }
    } finally { setSaving(false) }
  }

  const handleSave = async () => {
    const trimmedKey = apiKey.trim()
    const trimmedUrl = backendUrl.trim()
    const normalizedUrl = trimmedUrl ? normalizeApiUrl(trimmedUrl) : ''

    if (trimmedKey) localStorage.setItem('manga-api-key', trimmedKey)
    else localStorage.setItem('manga-api-key', '')

    if (normalizedUrl) {
      localStorage.setItem('manga-backend-url', normalizedUrl)
      setBackendUrl(normalizedUrl)
    } else {
      localStorage.removeItem('manga-backend-url')
      setBackendUrl('')
    }

    api.defaults.baseURL = resolveBaseURL()
    const { ExtensionManager } = await import('../../lib/extensions')
    ExtensionManager.getInstance().reinit()
    await testConnection(normalizedUrl, trimmedKey)
  }

  const [notifEnabled, setNotifEnabled] = useState(localStorage.getItem('notifications-enabled') === 'true')
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>('Notification' in window ? Notification.permission : 'denied')
  const isTauri = !!(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__
  const [autoLaunch, setAutoLaunch] = useState(false)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if ('Notification' in window) setNotifPermission(Notification.permission)
  }, [])

  useEffect(() => {
    if (!isTauri) return
    import('@tauri-apps/api/core').then(({ invoke }) => {
      invoke<boolean>('get_auto_launch').then(v => setAutoLaunch(v)).catch(() => {})
    }).catch(() => {})
  }, [isTauri])

  const handleEnableNotif = async () => {
    if (!('Notification' in window)) { show('Notifications not supported in this browser.', 'warning'); return }
    const perm = await Notification.requestPermission()
    setNotifPermission(perm)
    if (perm === 'granted') { localStorage.setItem('notifications-enabled', 'true'); setNotifEnabled(true) }
  }

  const MODES = [
    { id: 'dark'   as const, label: 'Dark',   Icon: Moon,       bg: '#050505', fg: '#fafafa' },
    { id: 'light'  as const, label: 'Light',  Icon: Sun,        bg: '#f4f4f5', fg: '#09090b' },
    { id: 'amoled' as const, label: 'AMOLED', Icon: Smartphone, bg: '#000000', fg: '#fafafa' },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <div className="hidden lg:block" style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: 26, fontWeight: 900, color: 'var(--fg)', marginBottom: 4 }}>General</h2>
        <p style={{ fontSize: 13, color: 'var(--muted2)' }}>Core preferences and connection settings.</p>
      </div>

      <motion.section className="glass-card" style={SECTION}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        transition={{ delay: 0, duration: 0.4, ease }}
      >
        <CardLabel icon={Palette} title="Appearance" />

        <div style={{ fontSize: 10, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--muted3)', marginBottom: 10 }}>Theme Mode</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8, marginBottom: 20 }}>
          {MODES.map(({ id, label, Icon, bg, fg }) => {
            const isActive = modeActive(id)
            return (
              <button key={id} onClick={() => setMode(id)}
                style={{ position: 'relative', padding: '16px 8px 14px', borderRadius: 16, border: `2px solid ${isActive ? 'var(--accent)' : 'var(--border)'}`, background: isActive ? 'rgba(var(--accent-rgb,220,38,38),0.06)' : 'var(--surface)', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, transition: 'border-color 0.15s' }}
              >
                <div style={{ width: 48, height: 48, borderRadius: 999, background: bg, border: '1px solid rgba(128,128,128,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon style={{ width: 20, height: 20, color: fg }} />
                </div>
                <span style={{ fontSize: 12, fontWeight: 800, color: isActive ? 'var(--accent)' : 'var(--muted2)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</span>
                {isActive && <span style={{ position: 'absolute', top: 8, right: 8, width: 8, height: 8, borderRadius: 999, background: 'var(--accent)' }} />}
              </button>
            )
          })}
        </div>

        <div style={{ fontSize: 10, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--muted3)', marginBottom: 12 }}>Accent Color</div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          {ACCENTS.map(({ id, color }) => (
            <button key={id} onClick={() => setAccent(id)} title={id}
              style={{ width: 36, height: 36, borderRadius: 999, background: color, border: `3px solid ${accent === id ? 'var(--fg)' : 'transparent'}`, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'border-color 0.15s, transform 0.1s', transform: accent === id ? 'scale(1.15)' : 'scale(1)' }}
            >
              {accent === id && <Check style={{ width: 14, height: 14, color: '#fff' }} />}
            </button>
          ))}
        </div>
      </motion.section>

      <motion.section className="glass-card" style={SECTION}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        transition={{ delay: 0.07, duration: 0.4, ease }}
      >
        <CardLabel icon={Plug} title="Connection" />

        <div style={{ marginBottom: 6, fontSize: 10, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--muted3)' }}>Backend URL</div>
        <div style={{ position: 'relative', marginBottom: 6 }}>
          <Link2 style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', width: 14, height: 14, color: 'var(--muted3)', pointerEvents: 'none' }} />
          <input
            type="text" value={backendUrl} onChange={e => setBackendUrl(e.target.value)}
            placeholder="https://api.manga-dl.local/v3"
            style={{ ...INPUT_STYLE, paddingLeft: 38 }}
          />
        </div>
        <div style={{ fontSize: 11, color: 'var(--muted3)', marginBottom: 16 }}>Root URL of your self-hosted manga-dl instance.</div>

        <div style={{ marginBottom: 6, fontSize: 10, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--muted3)' }}>API Key</div>
        <div style={{ position: 'relative', marginBottom: 16 }}>
          <Key style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', width: 14, height: 14, color: 'var(--muted3)', pointerEvents: 'none' }} />
          <input
            type={showKey ? 'text' : 'password'} value={apiKey} onChange={e => setApiKey(e.target.value)}
            placeholder="Enter your X-API-Key..."
            style={{ ...INPUT_STYLE, paddingLeft: 38, paddingRight: 44 }}
          />
          <button onClick={() => setShowKey(v => !v)}
            style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', padding: 4, display: 'flex', alignItems: 'center', color: 'var(--muted3)' }}
          >
            {showKey ? <EyeOff style={{ width: 15, height: 15 }} /> : <Eye style={{ width: 15, height: 15 }} />}
          </button>
        </div>

        {connStatus && (
          <div style={{ fontSize: 12, padding: '9px 12px', borderRadius: 10, marginBottom: 14, background: connStatus.type === 'ok' ? 'rgba(74,222,128,0.08)' : 'rgba(220,38,38,0.08)', border: `1px solid ${connStatus.type === 'ok' ? 'rgba(74,222,128,0.3)' : 'rgba(220,38,38,0.25)'}`, color: connStatus.type === 'ok' ? 'rgb(74,222,128)' : 'var(--accent)', fontWeight: 600 }}>
            {connStatus.msg}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button onClick={() => testConnection()} disabled={saving} className="btn-secondary" style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
            {saving ? <ThemedSpinner size="xs" /> : null}
            Test
          </button>
          <button onClick={handleSave} disabled={saving} className="btn-primary" style={{ fontSize: 13 }}>
            Save
          </button>
        </div>
      </motion.section>

      <motion.section className="glass-card" style={SECTION}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        transition={{ delay: 0.14, duration: 0.4, ease }}
      >
        <CardLabel icon={BellRing} title="Notifications" />

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, minHeight: 52 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--fg)' }}>Push Notifications</div>
            <div style={{ fontSize: 12, color: 'var(--muted2)', marginTop: 3 }}>
              {notifPermission === 'denied' ? 'Blocked - enable in site settings' : 'Alerts for new chapters and library updates'}
            </div>
          </div>
          {notifEnabled && notifPermission === 'granted' ? (
            <button onClick={() => { localStorage.setItem('notifications-enabled', 'false'); setNotifEnabled(false) }}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, border: '1px solid rgba(74,222,128,0.3)', background: 'rgba(74,222,128,0.1)', fontSize: 12, fontWeight: 700, color: 'rgb(74,222,128)', cursor: 'pointer', flexShrink: 0 }}
            >
              <BellOff style={{ width: 14, height: 14 }} /> Enabled
            </button>
          ) : (
            <button onClick={handleEnableNotif} disabled={notifPermission === 'denied'}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, border: '1px solid rgba(251,191,36,0.3)', background: 'rgba(251,191,36,0.1)', fontSize: 12, fontWeight: 700, color: 'rgb(251,191,36)', cursor: 'pointer', opacity: notifPermission === 'denied' ? 0.4 : 1, flexShrink: 0 }}
            >
              <Bell style={{ width: 14, height: 14 }} /> Enable
            </button>
          )}
        </div>

        <div style={ROW}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--fg)' }}>Sync on Wi-Fi Only</div>
            <div style={{ fontSize: 12, color: 'var(--muted2)', marginTop: 3 }}>Only check your library for new chapters when on Wi-Fi</div>
          </div>
          <Toggle on={syncWifiOnly} onToggle={() => setSyncWifiOnly(!syncWifiOnly)} />
        </div>

        <div style={ROW}>
          <div style={{ flex: 1, minWidth: 0, paddingRight: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--fg)' }}>Concurrent Downloads</div>
              {downloadEnv.isEligibleForConcurrencyBoost ? (
                <span style={{ fontSize: 9, fontWeight: 800, padding: '1px 6px', borderRadius: 6, background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.3)', color: 'var(--accent)' }}>
                  Local Turbo
                </span>
              ) : (
                <span style={{ fontSize: 9, fontWeight: 700, padding: '1px 6px', borderRadius: 6, background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border)', color: 'var(--muted2)' }}>
                  Cloud Safe (1x)
                </span>
              )}
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted2)', marginTop: 3 }}>
              {downloadEnv.isEligibleForConcurrencyBoost
                ? `Local server detected (${downloadEnv.serverHostname}:${downloadEnv.serverPort}). Multiple chapters download concurrently.`
                : 'Locked to 1 chapter on remote cloud server to protect bandwidth and prevent 504 timeouts.'}
            </div>
          </div>
          {downloadEnv.isEligibleForConcurrencyBoost ? (
            <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
              {[1, 2, 3, 4].map((num) => (
                <button
                  key={num}
                  onClick={() => handleSetConcurrency(num)}
                  style={{
                    padding: '6px 11px',
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                    border: '1px solid',
                    borderColor: localConcurrency === num ? 'var(--accent)' : 'var(--border)',
                    background: localConcurrency === num ? 'var(--accent)' : 'var(--surface-hover)',
                    color: localConcurrency === num ? '#fff' : 'var(--fg)',
                    transition: 'all 0.15s',
                  }}
                >
                  {num}x
                </button>
              ))}
            </div>
          ) : (
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted2)', padding: '6px 12px', background: 'var(--surface-hover)', borderRadius: 8, border: '1px solid var(--border)' }}>
              1 chapter
            </span>
          )}
        </div>

        <div style={ROW}>
          <div style={{ flex: 1, minWidth: 0, paddingRight: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--fg)' }}>Auto-Save to Local Folder</div>
              {localDirName ? (
                <span style={{ fontSize: 9, fontWeight: 800, padding: '1px 6px', borderRadius: 6, background: 'rgba(74,222,128,0.15)', border: '1px solid rgba(74,222,128,0.3)', color: 'rgb(74,222,128)' }}>
                  Active
                </span>
              ) : (
                <span style={{ fontSize: 9, fontWeight: 700, padding: '1px 6px', borderRadius: 6, background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border)', color: 'var(--muted2)' }}>
                  Default Downloads
                </span>
              )}
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted2)', marginTop: 3 }}>
              {isFsSupported
                ? localDirName
                  ? `Writing directly to folder: "${localDirName}". Chapters are organized into series subfolders without download popups.`
                  : 'Select an existing folder on your computer (e.g. ~/Manga) to save downloaded chapters directly to disk.'
                : 'Direct directory streaming is supported on Chrome, Edge, and Brave. Fallback to standard browser downloads is active.'}
            </div>
          </div>
          {isFsSupported && (
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              <button
                onClick={handlePickDirectory}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 12px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-hover)',
                  color: 'var(--fg)',
                }}
              >
                {localDirName ? <FolderCheck style={{ width: 14, height: 14, color: 'rgb(74,222,128)' }} /> : <FolderOpen style={{ width: 14, height: 14 }} />}
                {localDirName ? 'Change Folder' : 'Choose Folder'}
              </button>
              {localDirName && (
                <button
                  onClick={handleClearDirectory}
                  title="Reset to default browser downloads"
                  style={{
                    padding: '7px 10px',
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: '1px solid var(--border)',
                    background: 'var(--surface-hover)',
                    color: 'var(--muted2)',
                  }}
                >
                  Reset
                </button>
              )}
            </div>
          )}
        </div>
      </motion.section>

      <motion.section className="glass-card" style={SECTION}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        transition={{ delay: 0.21, duration: 0.4, ease }}
      >
        <CardLabel icon={ShieldCheck} title="Privacy" />

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, minHeight: 52 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--fg)' }}>Incognito Mode</div>
            <div style={{ fontSize: 12, color: 'var(--muted2)', marginTop: 3 }}>Reading progress will not be saved to history</div>
          </div>
          <Toggle on={incognitoMode} onToggle={() => setIncognitoMode(!incognitoMode)} />
        </div>

        {Capacitor.isNativePlatform() && (
          <div style={ROW}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--fg)' }}>Haptic Feedback</div>
              <div style={{ fontSize: 12, color: 'var(--muted2)', marginTop: 3 }}>Vibrate lightly on page turn</div>
            </div>
            <Toggle on={hapticFeedback} onToggle={() => setHapticFeedback(!hapticFeedback)} />
          </div>
        )}

        {Capacitor.isNativePlatform() && (
          <div style={ROW}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--fg)' }}>Biometric App Lock</div>
              <div style={{ fontSize: 12, color: 'var(--muted2)', marginTop: 3 }}>Require fingerprint / face to open app</div>
            </div>
            <Toggle on={appLockEnabled} onToggle={async () => {
              if (!appLockEnabled) {
                try {
                  const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
                  const { isAvailable } = await BiometricAuth.checkBiometry()
                  if (!isAvailable) { show('No biometric authentication available.', 'warning'); return }
                  await BiometricAuth.authenticate({ reason: 'Enable biometric app lock', cancelTitle: 'Cancel' })
                  setAppLockEnabled(true)
                } catch { /* cancelled */ }
              } else { setAppLockEnabled(false) }
            }} />
          </div>
        )}

        {isTauri && (
          <div style={ROW}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--fg)' }}>Launch on Startup</div>
              <div style={{ fontSize: 12, color: 'var(--muted2)', marginTop: 3 }}>Start manga-dl automatically when you log in</div>
            </div>
            <Toggle on={autoLaunch} onToggle={async () => {
              const next = !autoLaunch; setAutoLaunch(next)
              const { invoke } = await import('@tauri-apps/api/core')
              invoke('set_auto_launch', { enabled: next }).catch(() => setAutoLaunch(!next))
            }} />
          </div>
        )}
      </motion.section>

      <button
        onClick={handleClearImageCache}
        disabled={clearingCache}
        style={{ width: '100%', padding: '14px', borderRadius: 16, border: '1px solid rgba(220,38,38,0.2)', background: 'rgba(220,38,38,0.06)', color: 'var(--accent)', fontSize: 14, fontWeight: 700, cursor: clearingCache ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: clearingCache ? 0.6 : 1 }}
      >
        {clearingCache ? <ThemedSpinner size="xs" /> : <Trash2 style={{ width: 16, height: 16 }} />}
        {cacheClearedSuccess ? 'Cache Cleared!' : 'Clear Image & Reading Cache'}
      </button>
    </div>
  )
}
