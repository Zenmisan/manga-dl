import { describe, expect, it } from 'bun:test'
import { generateMangaUsername, isValidUsername, USERNAME_REGEX } from './usernameGenerator'

describe('usernameGenerator', () => {
  it('always produces valid 3-24 char lowercase alphanumeric/underscore usernames', () => {
    for (let i = 0; i < 200; i++) {
      const name = generateMangaUsername()
      expect(name.length).toBeGreaterThanOrEqual(3)
      expect(name.length).toBeLessThanOrEqual(24)
      expect(USERNAME_REGEX.test(name)).toBe(true)
      expect(isValidUsername(name)).toBe(true)
    }
  })

  it('avoids returning the excluded username', () => {
    const first = generateMangaUsername()
    for (let i = 0; i < 25; i++) {
      const next = generateMangaUsername(first)
      expect(next).not.toBe(first)
    }
  })

  it('produces varied usernames across consecutive calls', () => {
    const generated = new Set<string>()
    for (let i = 0; i < 30; i++) {
      generated.add(generateMangaUsername())
    }
    expect(generated.size).toBeGreaterThan(20)
  })

  it('validates usernames accurately', () => {
    expect(isValidUsername('ab')).toBe(false)
    expect(isValidUsername('abc')).toBe(true)
    expect(isValidUsername('shadow_ronin_42')).toBe(true)
    expect(isValidUsername('bad-name')).toBe(false)
    expect(isValidUsername('bad space')).toBe(false)
    expect(isValidUsername('a'.repeat(25))).toBe(false)
  })
})
