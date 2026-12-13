const PREFIXES = [
  'akira', 'crimson', 'cyber', 'dusk', 'echo', 'frost', 'ghost', 'hollow',
  'ink', 'jade', 'kage', 'kuro', 'lunar', 'mist', 'neon', 'night',
  'obsidian', 'phantom', 'scarlet', 'shadow', 'shiro', 'silent', 'silver',
  'solar', 'sora', 'storm', 'void', 'zen', 'zero', 'astral',
] as const

const NOUNS = [
  'ronin', 'shinobi', 'samurai', 'shogun', 'yokai', 'oni', 'kunoichi',
  'mecha', 'isekai', 'shonen', 'seinen', 'sensei', 'mangaka', 'kitsune',
  'tengu', 'katana', 'blade', 'drifter', 'nomad', 'monarch', 'slayer',
  'reader', 'panel', 'chapter', 'inkwell', 'scribe', 'vagabond', 'alchemist',
  'phantom', 'titan',
] as const

export const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/

export function isValidUsername(value: string): boolean {
  return USERNAME_REGEX.test(value.trim().toLowerCase())
}

function randomIndex(max: number): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1)
    crypto.getRandomValues(buf)
    return buf[0] % max
  }
  return Math.floor(Math.random() * max)
}

/**
 * Generate a valid manga/anime-themed username locally (3-24 chars, [a-z0-9_]).
 * Runs synchronously with zero network calls or external API keys.
 */
export function generateMangaUsername(exclude?: string): string {
  const normalizedExclude = exclude?.trim().toLowerCase() ?? ''

  for (let attempt = 0; attempt < 10; attempt++) {
    const prefix = PREFIXES[randomIndex(PREFIXES.length)]
    const noun = NOUNS[randomIndex(NOUNS.length)]
    const num = 10 + randomIndex(990) // 10..999
    const useUnderscore = randomIndex(3) !== 0
    const base = useUnderscore ? `${prefix}_${noun}` : `${prefix}${noun}`
    const candidate = `${base}_${num}`.slice(0, 24).replace(/_+$/, '')

    if (USERNAME_REGEX.test(candidate) && candidate !== normalizedExclude) {
      return candidate
    }
  }

  return `reader_${1000 + randomIndex(9000)}`
}
