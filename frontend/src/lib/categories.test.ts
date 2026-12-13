import { describe, expect, mock, test } from 'bun:test'

// categories.ts imports the Supabase client; stub it so the pure helpers load without env vars.
mock.module('./supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }))

const { applyStatus, getStatusFromList } = await import('./categories')

describe('applyStatus', () => {
  test('sets a status on an unassigned title', () => {
    expect(applyStatus({}, 'Solo Leveling', 'Reading')).toEqual({ 'solo leveling': ['Reading'] })
  })

  test('statuses are mutually exclusive but custom categories are kept', () => {
    const before = { 'solo leveling': ['Reading', 'Favourites'] }
    expect(applyStatus(before, 'Solo Leveling', 'Completed')).toEqual({ 'solo leveling': ['Favourites', 'Completed'] })
  })

  test('null clears the status only', () => {
    const before = { 'solo leveling': ['On Hold', 'Favourites'] }
    expect(applyStatus(before, 'Solo Leveling', null)).toEqual({ 'solo leveling': ['Favourites'] })
  })

  test('key is case- and whitespace-insensitive and input is not mutated', () => {
    const before = { 'solo leveling': ['Dropped'] }
    const after = applyStatus(before, '  SOLO Leveling ', 'Plan to Read')
    expect(after).toEqual({ 'solo leveling': ['Plan to Read'] })
    expect(before).toEqual({ 'solo leveling': ['Dropped'] })
  })
})

describe('getStatusFromList', () => {
  test('returns the status among assigned categories', () => {
    expect(getStatusFromList(['Favourites', 'On Hold'])).toBe('On Hold')
    expect(getStatusFromList(['Favourites'])).toBeNull()
    expect(getStatusFromList([])).toBeNull()
  })
})
