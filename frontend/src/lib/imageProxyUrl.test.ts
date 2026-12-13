import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { buildImageProxyUrl } from './utils'

describe('buildImageProxyUrl', () => {
  const raw = 'https://cdn.example.com/a b.jpg'
  // Bun exposes .env as import.meta.env; test the backend path without the Cloudflare worker.
  const saved = process.env.VITE_CF_IMAGE_PROXY
  beforeAll(() => { delete process.env.VITE_CF_IMAGE_PROXY })
  afterAll(() => { if (saved !== undefined) process.env.VITE_CF_IMAGE_PROXY = saved })

  test('uses the given backend base and omits an empty key', () => {
    expect(buildImageProxyUrl(raw, 'https://backup.example.com/api', '')).toBe(
      'https://backup.example.com/api/manga/image-proxy?url=https%3A%2F%2Fcdn.example.com%2Fa%20b.jpg',
    )
  })

  test('appends a real key, encoded', () => {
    expect(buildImageProxyUrl(raw, '/api', 'k&1')).toBe(
      '/api/manga/image-proxy?url=https%3A%2F%2Fcdn.example.com%2Fa%20b.jpg&api_key=k%261',
    )
  })

  test('never sends the retired shared key', () => {
    expect(buildImageProxyUrl(raw, '/api', 'mgdl-creator')).not.toContain('api_key')
  })

  test('uses the Cloudflare worker when configured', () => {
    process.env.VITE_CF_IMAGE_PROXY = 'https://worker.example.dev'
    expect(buildImageProxyUrl(raw, '/api', 'k')).toBe('https://worker.example.dev?url=https%3A%2F%2Fcdn.example.com%2Fa%20b.jpg')
    delete process.env.VITE_CF_IMAGE_PROXY
  })
})
