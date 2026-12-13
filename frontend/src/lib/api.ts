import axios from 'axios'
import { supabase } from './supabase'

import { Capacitor } from '@capacitor/core'

const isTauri = typeof window !== 'undefined' && !!(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__
const isCapacitor = Capacitor.isNativePlatform()
const isProd = import.meta.env?.PROD ?? false

export function normalizeApiUrl(url: string): string {
  let clean = url.trim().replace(/\/+$/, '')
  if (!clean) return ''

  // If missing protocol and not an internal relative path starting with '/', add protocol
  if (!/^https?:\/\//i.test(clean) && !clean.startsWith('/')) {
    if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\.|10\.)/i.test(clean)) {
      clean = `http://${clean}`
    } else {
      clean = `https://${clean}`
    }
  }

  if (!clean.endsWith('/api')) {
    clean += '/api'
  }
  return clean
}

export function resolveBaseURL(): string {
  // Allow explicit override from settings (works across all platforms)
  const custom = typeof localStorage !== 'undefined' ? localStorage.getItem('manga-backend-url') : null
  if (custom && custom.trim()) return normalizeApiUrl(custom)

  // Tauri desktop: backend is auto-started on localhost
  if (isTauri) return 'http://127.0.0.1:8000/api'

  const configuredBackend = import.meta.env.VITE_BACKEND_URL
    ? normalizeApiUrl(import.meta.env.VITE_BACKEND_URL)
    : 'https://manga-dl.onrender.com/api'

  // Capacitor mobile: default to configured backend
  if (isCapacitor) return configuredBackend

  // Web: prod hits backend directly, dev uses Vite proxy
  return isProd ? configuredBackend : '/api'
}

// Fallback URL used when primary backend fails (network error / timeout)
// Set VITE_BACKUP_BACKEND_URL in .env to enable automatic failover
const BACKUP_URL = import.meta.env.VITE_BACKUP_BACKEND_URL
  ? normalizeApiUrl(import.meta.env.VITE_BACKUP_BACKEND_URL)
  : null

// Session-local state: once failover activates, all requests use backup
let usingBackup = false

function getActiveBase(): string {
  if (usingBackup && BACKUP_URL) return BACKUP_URL
  return resolveBaseURL()
}

const api = axios.create({
  baseURL: resolveBaseURL(),
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
})

// Switch the whole session to the backup. Also updates api.defaults.baseURL, which
// image URLs (<img src>) are built from, so covers and pages follow the active host.
function switchToBackup(reason: string, detail?: unknown): void {
  if (!BACKUP_URL || usingBackup) return
  usingBackup = true
  api.defaults.baseURL = BACKUP_URL
  console.info(`[api] ${reason} — using backup:`, BACKUP_URL, detail ?? '')
}

/** Backend image-proxy URL on the active host (for sources the Cloudflare worker can't fetch). */
export function backendImageProxyUrl(rawUrl: string): string {
  const base = api.defaults.baseURL || getActiveBase()
  const key = typeof localStorage !== 'undefined' ? localStorage.getItem('manga-api-key') : null
  const keyParam = key && key !== 'mgdl-creator' ? `&api_key=${encodeURIComponent(key)}` : ''
  return `${base}/manga/image-proxy?url=${encodeURIComponent(rawUrl)}${keyParam}`
}

api.interceptors.request.use(async (config) => {
  // Fast-fail immediately if device is offline (0ms delay instead of 15s timeout)
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return Promise.reject(new axios.AxiosError('Network unreachable (device offline)', 'ERR_NETWORK', config))
  }

  // Apply active base (may have switched to backup)
  config.baseURL = getActiveBase()

  // Backup server has no API key — only attach key when on primary
  if (!usingBackup) {
    const apiKey = localStorage.getItem('manga-api-key') || import.meta.env.VITE_API_KEY
    if (apiKey) config.headers['X-API-Key'] = apiKey
  }

  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (session?.access_token) {
      config.headers['Authorization'] = `Bearer ${session.access_token}`
    }
  } catch {
    // Ignore if session can't be fetched
  }

  return config
})

// On network failure or server error, retry once against backup URL if available
api.interceptors.response.use(
  res => res,
  async (error) => {
    // Do not attempt backup failover if device is completely offline
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return Promise.reject(error)
    }
    const isNetworkError = !error.response && (error.code === 'ERR_NETWORK' || error.code === 'ECONNABORTED' || error.message === 'Network Error')
    const isServerError = error.response?.status >= 500
    if ((isNetworkError || isServerError) && BACKUP_URL && !usingBackup && !error.config?._retried) {
      switchToBackup('Primary backend failed')
      const retryConfig = { ...error.config, baseURL: BACKUP_URL, _retried: true }
      return api.request(retryConfig)
    }
    return Promise.reject(error)
  }
)

// Probe primary backend on startup; switch to backup immediately if unhealthy.
// Strips /api suffix to hit the root /health endpoint.
export async function initBackendFailover(): Promise<void> {
  if (!BACKUP_URL) return
  try {
    const apiBase = resolveBaseURL()
    const rootBase = apiBase.endsWith('/api') ? apiBase.slice(0, -4) : apiBase
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 5000)
    try {
      const res = await fetch(`${rootBase}/health`, { signal: ctrl.signal })
      if (!res.ok) throw new Error(`status ${res.status}`)
    } finally {
      clearTimeout(timer)
    }
  } catch (err) {
    switchToBackup('Primary health check failed', err)
  }
}

export default api
