import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// The shared key the app used to seed into every browser; never send it.
const RETIRED_KEYS = new Set(['mgdl-creator'])

// Build a cover/page image proxy URL.
// Prefers the Cloudflare Worker (VITE_CF_IMAGE_PROXY) which needs no API key.
// Falls back to the backend proxy (public route). A key is only added when the user set
// a real one in Settings; it goes in the URL because <img src> can't carry headers.
export function buildImageProxyUrl(rawUrl: string, apiBase: string, apiKey?: string | null): string {
  const cfProxy = import.meta.env?.VITE_CF_IMAGE_PROXY
  if (cfProxy) return `${cfProxy}?url=${encodeURIComponent(rawUrl)}`
  const key = (apiKey ?? '').trim()
  const keyParam = key && !RETIRED_KEYS.has(key) ? `&api_key=${encodeURIComponent(key)}` : ''
  return `${apiBase}/manga/image-proxy?url=${encodeURIComponent(rawUrl)}${keyParam}`
}
