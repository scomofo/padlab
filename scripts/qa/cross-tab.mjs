/** Two Chromium tabs finishing the same daily on a shared, isolated origin. */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright')
const root = fileURLToPath(new URL('../../', import.meta.url))
const server = process.env.PADLAB_BASE_URL ? null : await createServer({ root, server: { host: '127.0.0.1', port: 0 } })
const lock = 'padlab-lesson-save'
const seedXp = 37
const run = {
  lessonId: 'first-taps', stepIndex: 2, stepCleared: false, scored: true, tempoPct: 100, durationSec: 16,
  dailyAssignment: { date: '2026-01-15', lessonId: 'first-taps', modifierId: 'standard' }, dailyBonusXp: 60,
  summary: { perfect: 16, great: 0, good: 0, miss: 0, stray: 0, total: 16, accuracy: 100, stars: 3, maxCombo: 16, deltas: Array(16).fill(0) },
}

function finish(page, completion = run) {
  return page.evaluate(async input => {
    const { saveLessonCompletion } = await import('/src/store/lessonCompletion.ts')
    const { loadProfile } = await import('/src/store/profile.ts')
    return saveLessonCompletion(input, loadProfile())
  }, completion)
}

async function releaseWhenQueued(page) {
  for (let i = 0; i < 250; i++) {
    const { pending } = await page.evaluate(() => navigator.locks.query())
    if (new Set(pending.filter(p => p.name === lock).map(p => p.clientId)).size === 2) {
      await page.evaluate(() => window.releaseSaveLock())
      return
    }
    await delay(20)
  }
  assert.fail('Expected two distinct tabs waiting to save their lesson')
}

let browser
try {
  await server?.listen()
  const url = process.env.PADLAB_BASE_URL ?? server.resolvedUrls.local[0]
  browser = await chromium.launch({ executablePath: process.env.PADLAB_CHROMIUM_PATH, headless: true })
  // A returning player has a legacy profile and a practice checkmark, no Perform stars.
  const context = await browser.newContext({
    timezoneId: 'UTC',
    storageState: { cookies: [], origins: [{ origin: new URL(url).origin, localStorage: [
      { name: 'padlab-profile-v1', value: JSON.stringify({ xp: seedXp }) },
      { name: 'padlab-progress-v1', value: JSON.stringify({ 'first-taps': { stepsDone: [0] } }) },
    ] }] },
  })
  await context.clock.setFixedTime(new Date('2026-01-15T12:00:00Z'))
  const tabs = await Promise.all([context.newPage(), context.newPage()])
  const [a, b] = tabs
  const both = fn => Promise.all(tabs.map(page => fn(page)))
  const errors = []
  for (const tab of tabs) tab.on('pageerror', error => errors.push(error.message))
  await both(page => page.goto(url))
  await a.evaluate(name => new Promise((ready, reject) => {
    navigator.locks.request(name, () => new Promise(release => {
      window.releaseSaveLock = release
      ready()
    })).catch(reject)
  }), lock)
  const [results] = await Promise.all([both(finish), releaseWhenQueued(a)])
  const [first, second] = results.sort((x, y) => x.profile.sessions - y.profile.sessions)
  // A perfect 16-note run pays 233 XP, plus 40 for first clear and 60 for daily, once.
  assert.deepEqual(results.map(r => r.award.xpGained), [333, 233])
  assert.deepEqual(results.map(r => r.award.streakGrew), [true, false])
  assert.deepEqual(results.map(r => r.newBest), [true, false])
  assert.equal(first.profile.xp, seedXp + 333)
  assert.equal(first.profile.sessions, 1)
  assert.equal(second.profile.xp, seedXp + 566)
  assert.equal(second.profile.dailyXp, 566)
  assert.equal(second.profile.sessions, 2)
  assert.equal(second.profile.notesHit, 32)
  assert.equal(second.profile.streak, 1)
  assert.equal(second.profile.dailyChallengeDone, true)
  assert.deepEqual(second.profile.dailyAssignment, run.dailyAssignment)
  assert.deepEqual(second.progress['first-taps'], { stars: 3, bestAccuracy: 100, stepsDone: [0] })

  async function checkStorage({ profile, progress }) {
    await both(async page => {
      await page.waitForFunction(xp => JSON.parse(localStorage.getItem('padlab-profile-v1'))?.xp === xp,
        profile.xp, { timeout: 5000 })
      const stored = await page.evaluate(() => ({
        profile: JSON.parse(localStorage.getItem('padlab-profile-v1')),
        progress: JSON.parse(localStorage.getItem('padlab-progress-v1')),
      }))
      assert.deepEqual(stored, { profile, progress })
    })
  }
  await checkStorage(second)
  await both(page => page.reload())
  await checkStorage(second)
  const idle = await finish(b, { ...run, dailyBonusXp: 0,
    summary: { ...run.summary, perfect: 0, miss: 16, accuracy: 0, stars: 0, maxCombo: 0, deltas: [] } })
  assert.deepEqual(idle.profile, second.profile)
  assert.deepEqual(idle.progress, second.progress)
  assert.equal(idle.award.xpGained, 0)
  await checkStorage(second)
  const next = await finish(a)
  assert.equal(next.award.xpGained, 233)
  assert.equal(next.profile.xp, second.profile.xp + 233)
  assert.equal(next.profile.sessions, 3)
  await checkStorage(next)

  // Practice advances progress without adding a scored session. A temporary
  // database failure must not let an older snapshot erase that checkmark.
  await b.evaluate(() => Object.defineProperty(window, 'indexedDB', {
    configurable: true,
    get() { throw new DOMException('Blocked', 'SecurityError') },
  }))
  const practice = await finish(b, {
    ...run, summary: null, scored: false, dailyBonusXp: 0, stepIndex: 1, stepCleared: true,
  })
  assert.equal(practice.profile.sessions, 3)
  assert.deepEqual(practice.progress['first-taps'].stepsDone, [0, 1])
  await b.reload()
  const restored = await finish(b)
  assert.equal(restored.profile.sessions, 4)
  assert.deepEqual(restored.progress['first-taps'].stepsDone, [0, 1])
  await checkStorage(restored)
  assert.deepEqual(errors, [])
  console.log(`Chromium ${browser.version()} passed concurrent lesson saves, legacy import, reload, replay and fallback recovery`)
} finally {
  await browser?.close()
  await server?.close()
}
