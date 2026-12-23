import type { ScoreSummary } from '../engine/scoring'
import type { DailyAssignment } from '../lib/daily'
import { rungCleared } from '../lib/ladder'
import { applyRun, loadProfile, parseProfile, saveProfile, type Profile } from './profile'
import { loadProgress, parseProgress, saveLessonResult, saveStepDone } from './progress'

// Serialize updates to the legacy localStorage copies, including when the
// browser won't open IndexedDB. No user interaction occurs under the lock.
async function withLessonLock<T>(save: () => Promise<T>): Promise<T> {
  let pending: Promise<T> | undefined
  try {
    const locks = globalThis.navigator?.locks
    if (locks) {
      return await locks.request('padlab-lesson-save', () => {
        pending = save()
        return pending
      })
    }
  } catch {
    // If the lock failed after the save began, keep its original result.
    if (pending) return pending
  }
  return save()
}

interface Snapshot {
  profile: Profile
  progress: ReturnType<typeof loadProgress>
}

// Two renderers can see different localStorage values immediately after a lock
// handoff. Read and update both records together in one IndexedDB transaction.
// The first save imports the existing localStorage profile and progress.
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('padlab-lessons', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('saves')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => resolve(open.result)
    open.onblocked = () => {
      open.onsuccess = () => open.result.close()
      reject(new Error('Lesson storage is blocked'))
    }
  })
}

function parseSnapshot(value: unknown): Snapshot | undefined {
  if (!value || typeof value !== 'object' || !('profile' in value) || !('progress' in value)) return
  return { profile: parseProfile(value.profile), progress: parseProgress(value.progress) }
}

function preferSnapshot(saved: Snapshot | undefined, local: Profile): saved is Snapshot {
  if (!saved) return false
  // A legacy client may have saved another scored run without a revision.
  if (saved.profile.sessions !== local.sessions) return saved.profile.sessions > local.sessions
  return (saved.profile.lessonRevision ?? 0) >= (local.lessonRevision ?? 0)
}

/** Recover a committed save at startup even when the localStorage mirror failed. */
export async function restoreLessonSnapshot(): Promise<Snapshot | undefined> {
  if (!('indexedDB' in globalThis)) return
  let db: IDBDatabase | undefined
  try {
    db = await openDatabase()
    const read = db.transaction('saves').objectStore('saves').get('current')
    const value = await new Promise<unknown>((resolve, reject) => {
      read.onsuccess = () => resolve(read.result)
      read.onerror = () => reject(read.error)
    })
    const saved = parseSnapshot(value)
    if (preferSnapshot(saved, loadProfile())) return saved
  } catch {
    // The studio already has the synchronous localStorage copy.
  } finally {
    db?.close()
  }
}

async function updateSnapshot<T extends Snapshot>(update: (previous?: Snapshot) => T): Promise<T> {
  if (!('indexedDB' in globalThis)) return update()
  let db: IDBDatabase | undefined
  let result: T | undefined
  let started = false
  try {
    db = await openDatabase()
    const tx = db.transaction('saves', 'readwrite')
    await new Promise<void>((resolve, reject) => {
      tx.onabort = () => reject(tx.error)
      tx.oncomplete = () => resolve()
      const store = tx.objectStore('saves')
      const read = store.get('current')
      read.onsuccess = () => {
        try {
          const saved = parseSnapshot(read.result)
          started = true
          result = update(saved)
          store.put({ profile: result.profile, progress: result.progress }, 'current')
        } catch (error) {
          reject(error)
          tx.abort()
        }
      }
    })
  } catch (error) {
    // Storage can be unavailable, or run out of quota after updating the
    // localStorage copy. Only run the fallback if no update has started.
    if (started && !result) throw error
  } finally {
    db?.close()
  }
  return result ?? update()
}

interface Completion {
  lessonId: string
  stepIndex: number
  stepCleared: boolean
  /** Null for wait-mode Practice, which only remembers the lesson and step. */
  summary: ScoreSummary | null
  scored: boolean
  tempoPct: number
  dailyBonusXp: number
  dailyAssignment?: DailyAssignment
  durationSec: number
}

export function saveLessonCompletion(run: Completion, visit: Profile) {
  return withLessonLock(() => updateSnapshot((saved) => {
    // A different tab can finish while this player is open or waiting for the lock.
    // A run may have used the fallback while IndexedDB was temporarily denied.
    const local = loadProfile(visit)
    const latest = preferSnapshot(saved, local) ? saved : undefined
    const current = latest?.profile ?? local
    const { lessonId, summary, scored, tempoPct } = run
    const idle = summary && (summary.total <= 0 || summary.perfect + summary.great + summary.good === 0)
    const profile = idle ? current : { ...current, lessonRevision: (current.lessonRevision ?? 0) + 1 }
    const progress = latest?.progress ?? loadProgress()
    const prev = progress[lessonId]
    if (run.stepCleared) saveStepDone(lessonId, run.stepIndex, progress)
    if (!summary) {
      profile.lastLessonId = lessonId
      saveProfile(profile)
      return { profile, progress, award: null, newBest: false, newRung: null }
    }

    const newBest = scored && summary.accuracy > (prev?.bestAccuracy ?? 0)
    const newRung = rungCleared(prev, { tempoPct, stars: summary.stars, isLastStep: scored })
    if (scored) saveLessonResult(lessonId, summary.accuracy, summary.stars, tempoPct, progress)
    const award = applyRun({
      profile, lessonId, summary, scored, tempoPct, newRung,
      firstClear: (prev?.stars ?? 0) === 0,
      dailyBonusXp: run.dailyBonusXp,
      dailyAssignment: run.dailyAssignment,
      durationSec: run.durationSec,
      prevXp: profile.xp,
    })
    return { profile: award.profile, progress, award, newBest, newRung }
  }))
}
