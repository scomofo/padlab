/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveLessonCompletion } from '../../src/store/lessonCompletion'
import { loadProfile, saveProfile } from '../../src/store/profile'
import { saveLessonResult } from '../../src/store/progress'
import { RUNG_BONUS_XP } from '../../src/lib/ranks'

const run = {
  lessonId: 'first-taps', stepIndex: 2, stepCleared: false, scored: true, tempoPct: 100,
  summary: { perfect: 16, great: 0, good: 0, miss: 0, stray: 0, total: 16, accuracy: 100,
    stars: 3 as const, maxCombo: 16, deltas: [] },
  dailyBonusXp: 0, durationSec: 16,
}

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('lesson saves', () => {
  it('reads progress after the lock is granted and pays a ladder bonus once', async () => {
    saveLessonResult(run.lessonId, 100, 3)
    const stale = loadProfile()
    let release!: () => void
    const wait = new Promise<void>(resolve => { release = resolve })
    const request = vi.fn(async (_name: string, save: () => unknown) => {
      await wait
      return save()
    })
    vi.stubGlobal('navigator', { locks: { request } })
    const rung = { ...run, tempoPct: 105 }
    const pending = saveLessonCompletion(rung, stale)
    expect(request).toHaveBeenCalledOnce()
    saveProfile({ ...stale, xp: 84, sessions: 1 })
    release()
    const first = await pending
    const second = await saveLessonCompletion(rung, stale)
    expect(first.newRung).toBe(105)
    expect(second.newRung).toBeNull()
    expect(first.award!.xpGained - second.award!.xpGained).toBe(RUNG_BONUS_XP)
    expect(second.profile.xp).toBe(84 + first.award!.xpGained + second.award!.xpGained)
    expect(loadProfile().sessions).toBe(3)
  })

  it('falls back when lock and database access are denied', async () => {
    vi.stubGlobal('navigator', { locks: { request: () => Promise.reject(new Error('denied')) } })
    vi.stubGlobal('indexedDB', { open() { throw new Error('blocked') } })
    const stale = loadProfile()
    const first = await saveLessonCompletion(run, stale)
    const next = await saveLessonCompletion(run, stale)
    expect(next.profile.xp).toBe(first.profile.xp + next.award!.xpGained)
    expect(loadProfile().sessions).toBe(2)
  })

  it('never retries a committed reward on a late lock failure', async () => {
    vi.stubGlobal('navigator', { locks: { async request(_name: string, save: () => unknown) {
      await save()
      throw new Error('late failure')
    } } })
    const saved = await saveLessonCompletion(run, loadProfile())
    expect(saved.profile.xp).toBe(273)
    expect(loadProfile().sessions).toBe(1)
  })

  it('retains visit rewards when storage is read-only and respects a newer persisted profile', async () => {
    saveProfile({ ...loadProfile(), xp: 20 })
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
    const first = await saveLessonCompletion(run, loadProfile())
    const second = await saveLessonCompletion(run, first.profile)
    expect(second.profile.sessions).toBe(2)
    expect(second.profile.xp).toBe(20 + first.award!.xpGained + second.award!.xpGained)
    write.mockRestore()
    saveProfile({ ...loadProfile(), sessions: 5, xp: 900 })
    const third = await saveLessonCompletion(run, second.profile)
    expect(third.profile.xp).toBe(900 + third.award!.xpGained)
    expect(loadProfile().sessions).toBe(6)
  })
})
