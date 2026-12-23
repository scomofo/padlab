import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import type { Lesson, LessonProgress } from '../engine/types'
import type { Guide } from '../guides/types'
import type { GuideProgress } from '../store/progress'
import type { Profile } from '../store/profile'
import { DAILY_XP_GOAL, displayStreak, streakStatus } from '../store/profile'
import { COURSES, courseTitle } from '../lessons/courses'
import { courseProgress, totalStars } from '../lessons/courseProgress'
import { midi } from '../midi/midiManager'
import { dailyLesson, dailyPadLimit, recommendLesson, resumeStep, stepDone, stepsDoneCount, weekDots } from '../lib/curriculum'
import { DAILY_MODIFIERS, dailyBlurb, dailyModifier, type DailyAssignment } from '../lib/daily'
import { ladderLabel } from '../lib/ladder'
import { rankForXp } from '../lib/ranks'
import { PadGrid } from './PadGrid'
import { usePadKeyboard } from '../input/usePadKeyboard'
import { padBus } from '../input/inputBus'
import { unlockAudio } from '../audio/audio'
import type { PerformanceRun } from '../store/history'
import { ReplayCard } from './ReplayCard'
import { SessionCard } from './SessionCard'
import { buildSession, type PracticeSession } from '../lib/session'
import { useLocalDay } from '../lib/useLocalDay'
import { RhythmPreview } from './RhythmPreview'

export interface LibraryFilters {
  query: string
  padCount: 'all' | 8 | 16
  level: 'all' | number
}

interface LessonBrowserProps {
  lessons: Lesson[]
  guides: Guide[]
  progress: Record<string, LessonProgress>
  guideProgress: Record<string, GuideProgress>
  profile: Profile
  history: PerformanceRun[]
  session: PracticeSession | null
  filters: LibraryFilters
  onFiltersChange: (filters: LibraryFilters) => void
  scrollPositionRef: RefObject<number>
  onStartSession: () => void
  onOpen: (lesson: Lesson, opts?: { daily?: DailyAssignment; autoStart?: boolean; perform?: boolean; tempoPct?: number }) => void
  onOpenGuide: (guide: Guide) => void
  onOpenSetup: () => void
  onOpenJam: () => void
  /** False while DeviceSetup overlay is open — its own 16-pad listener owns keys. */
  keyboardEnabled?: boolean
}

export function LessonBrowser({
  lessons, guides, progress, guideProgress, profile, history, session, onStartSession, onOpen, onOpenGuide, onOpenSetup, onOpenJam,
  filters, onFiltersChange, scrollPositionRef, keyboardEnabled = true,
}: LessonBrowserProps) {
  const browser = useRef<HTMLDivElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const [, bump] = useState(0)
  const [jammed, setJammed] = useState(false)
  const today = useLocalDay()

  useLayoutEffect(() => {
    if (browser.current) browser.current.scrollTop = scrollPositionRef.current
  }, [scrollPositionRef])

  useEffect(() => midi.onStatusChange(() => bump((n) => n + 1)), [])
  useEffect(() => padBus.subscribe(() => setJammed(true)), [])
  usePadKeyboard(8, keyboardEnabled)

  const { filtered, filteredGuides } = useMemo(() => {
    const words = filters.query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
    const matches = (item: Lesson | Guide) => {
      const text = `${item.title} ${courseTitle(item.course)} ${'genre' in item ? item.genre : `${item.device} ${item.blurb}`}`.toLocaleLowerCase()
      return (filters.padCount === 'all' || item.padCount === filters.padCount)
        && (filters.level === 'all' || item.level === filters.level)
        && words.every((word) => text.includes(word))
    }
    return { filtered: lessons.filter(matches), filteredGuides: guides.filter(matches) }
  }, [lessons, guides, filters])
  const levels = useMemo(() => [...new Set([...lessons, ...guides].map((item) => item.level))].sort((a, b) => a - b), [lessons, guides])
  const hasFilters = filters.query.trim() !== '' || filters.padCount !== 'all' || filters.level !== 'all'
  const resetFilters = useCallback(() => {
    onFiltersChange({ query: '', padCount: 'all', level: 'all' })
    searchInput.current?.focus()
  }, [onFiltersChange])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && hasFilters) {
        resetFilters()
        return
      }
      const target = e.target as HTMLElement | null
      if (target && (['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable)) return
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        searchInput.current?.focus()
        return
      }
      if (e.key === 'Home') {
        if (browser.current) {
          browser.current.scrollTop = 0
          scrollPositionRef.current = 0
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [hasFilters, resetFilters, scrollPositionRef])

  const byCourse = useMemo(() => {
    const map = new Map<string, Lesson[]>()
    for (const l of filtered) {
      const list = map.get(l.course)
      if (list) list.push(l)
      else map.set(l.course, [l])
    }
    return map
  }, [filtered])

  const guidesByCourse = useMemo(() => {
    const map = new Map<string, Guide[]>()
    for (const g of filteredGuides) {
      const list = map.get(g.course)
      if (list) list.push(g)
      else map.set(g.course, [g])
    }
    return map
  }, [filteredGuides])

  const next = recommendLesson(lessons, progress, profile.lastLessonId)
  const fresh = profile.xp === 0 && Object.keys(progress).length === 0
  const startLesson = fresh ? lessons.find((l) => l.id === 'first-taps') ?? next : next
  const rank = rankForXp(profile.xp)
  const stars = totalStars(lessons, progress)
  const status = streakStatus(profile)
  const shownStreak = displayStreak(profile)
  const dailyXp = profile.dailyXpDate === today ? profile.dailyXp : 0
  const dailyDone = profile.dailyChallengeDate === today && profile.dailyChallengeDone
  const dailyPct = Math.min(100, Math.round((dailyXp / DAILY_XP_GOAL) * 100))
  const dots = weekDots(profile.week)
  const minutes = Math.round(profile.secondsPracticed / 60)

  const primary = midi.primaryDevice()
  const device = primary.input
  const maxPads = dailyPadLimit(filters.padCount, device?.profile.padCount, midi.customMap)
  // A first clear can change both the eligible charts and the modifier.
  // Keep the earned card intact even if the player switches controllers.
  const cleared = dailyDone && profile.dailyAssignment?.date === today ? profile.dailyAssignment : undefined
  const daily = cleared
    ? lessons.find((lesson) => lesson.id === cleared.lessonId)
    : dailyLesson(lessons, progress, maxPads, today)
  const twist = cleared ? DAILY_MODIFIERS[cleared.modifierId] : dailyModifier(progress, today)
  const extraInputs = midi.inputs.length - (device ? 1 : 0)
  // The browser's device ids can change under us (OS MIDI backend restarts);
  // the manager re-links the remembered controller by name+manufacturer and
  // says so here instead of silently showing the wrong device.
  const deviceNotice =
    primary.status === 'relinked'
      ? ' · reconnected'
      : primary.status === 'fallback' && primary.remembered
        ? ` · “${primary.remembered.name}” not found`
        : ''
  const deviceLabel =
    midi.status === 'unsupported' ? 'Web MIDI unavailable — use Chrome/Edge (keys still work)'
    : midi.status === 'denied' ? 'MIDI access blocked — keys & pads still work'
    : device
      ? `${device.name}${extraInputs > 0 ? ` +${extraInputs}` : ''} — ${midi.customMap ? 'custom mapping' : device.profile.label}${deviceNotice}`
    : 'No MIDI device — keyboard & pads work'

  return (
    <div className="browser" ref={browser} onScroll={(event) => { scrollPositionRef.current = event.currentTarget.scrollTop }}>
      <header className="browser-head">
        <div>
          <div className="logo">Pad<span>Lab</span></div>
          <div className="muted tagline">Finger drumming. One groove at a time.</div>
        </div>
        <button className="device-chip" aria-label={`Open device and settings. ${deviceLabel}`} onClick={onOpenSetup}>
          <span className={device ? 'dot on' : 'dot'} />
          {deviceLabel}
          <span className="gear" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09A1.65 1.65 0 0 0 15 4.6a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </span>
        </button>
      </header>

      <section className="hub-actions" aria-label="Recommended practice">
        <button
          className="continue-card"
          onClick={() => {
            void unlockAudio()
            onOpen(startLesson, { autoStart: true })
          }}
        >
          <span className="muted kicker">{fresh ? 'Start here' : 'Continue'}</span>
          <h2>{fresh ? 'First Taps' : next.title}</h2>
          <p className="muted">
            {fresh
              ? 'One kick. Four beats. Land on the click.'
              : `${next.genre} · ${next.bpm} BPM · LV ${next.level} · Step ${resumeStep(next, progress[next.id]) + 1} of ${next.steps.length}: ${next.steps[resumeStep(next, progress[next.id])].name}`}
          </p>
          <span className="btn primary play-now">{fresh ? 'Play now ›' : 'Keep going ›'}</span>
        </button>
        <button
          className="daily-card"
          disabled={!daily}
          onClick={() => {
            if (!daily) return
            void unlockAudio()
            onOpen(daily, {
              daily: { date: today, lessonId: daily.id, modifierId: twist.id },
              autoStart: true,
            })
          }}
        >
          <span className="muted kicker">Daily groove{twist.id !== 'standard' ? ` · ${twist.name}` : ''}</span>
          <h2>{daily?.title ?? 'Lesson unavailable'}</h2>
          <p className="muted">{daily ? dailyBlurb(daily, twist) : 'This lesson is no longer in the library.'}</p>
          {daily && twist.id !== 'standard' && <p className="muted daily-rule">{twist.rule}</p>}
          <span className={dailyDone ? 'daily-status done' : 'daily-status'}>
            {dailyDone ? 'Cleared today' : 'Take it on ›'}
          </span>
        </button>
      </section>

      <section className="warmup" aria-labelledby="deck-title">
        <div className="warmup-head">
          <div>
            <span className="deck-kicker"><span className="dot on" /> Ready when you are</span>
            <h2 id="deck-title">The deck</h2>
            <p className="muted">
              {jammed ? 'Keep going — Z X C V / A S D F' : 'Tap a pad. Keyboard works too. MIDI if you have it.'}
            </p>
            <div className="deck-key-hint" aria-hidden="true"><kbd>Z X C V</kbd><kbd>A S D F</kbd></div>
            <button className="btn deck-jam" title="Record your pads, layer a groove, and loop it" onClick={onOpenJam}>Open Jam ›</button>
          </div>
        </div>
        <PadGrid padCount={8} compact />
      </section>

      <section className="hub-stats">
        <div className="stat-card">
          <div className="stat-label">
            {status === 'safe' ? 'Streak' : status === 'at-risk' ? 'Streak at risk' : status === 'frozen' ? 'Streak frozen' : 'Streak'}
          </div>
          <div className={status === 'at-risk' ? 'stat-value warn' : status === 'frozen' ? 'stat-value frost' : 'stat-value'}>
            {shownStreak > 0 ? `${shownStreak}d` : '—'}
          </div>
          <div className="muted">
            {status === 'safe' ? 'Goal done today'
              : status === 'at-risk' ? 'Perform today to keep it'
              : status === 'frozen' ? 'Perform today to save it'
              : status === 'broken' ? `Best: ${profile.longestStreak}d · start again`
              : 'Play a Perform step'}
          </div>
          {profile.freezes > 0 && (
            <div className="streak-freezes">{profile.freezes === 1 ? '1 freeze' : `${profile.freezes} freezes`}</div>
          )}
        </div>
        <div className="stat-card">
          <div className="stat-label">{rank.current.name}</div>
          <div className="stat-value">{profile.xp} XP</div>
          <div className="muted">{rank.next ? `${rank.next.xp - profile.xp} to ${rank.next.name}` : 'Max rank'}</div>
          <div className="stat-bar"><span style={{ width: `${Math.round(rank.into * 100)}%` }} /></div>
        </div>
        <div className="stat-card goal">
          <div className="stat-label">Today</div>
          <div className="stat-value">{dailyXp}<span className="muted"> / {DAILY_XP_GOAL} XP</span></div>
          <div className="muted">{dailyPct >= 100 ? `Goal done · ${stars} stars · ${minutes} min` : `${stars} stars · ${minutes} min on pads`}</div>
          <div className="goal-ring" style={{ '--pct': `${dailyPct}%` } as CSSProperties} aria-label={`Daily goal ${dailyPct}%`}>
            <span>{dailyPct}%</span>
          </div>
        </div>
      </section>

      <div className="week-dots" aria-label="Last seven days">
        {dots.map((on, i) => (
          <span key={i} className={on ? (i === 6 ? 'week-dot on today' : 'week-dot on') : (i === 6 ? 'week-dot today' : 'week-dot')} />
        ))}
      </div>

      <SessionCard lessons={lessons} session={session}
        suggestion={buildSession(lessons, progress, profile.lastLessonId)} onStart={onStartSession} />

      <ReplayCard lessons={lessons} history={history} onReplay={(lesson, tempoPct) => {
        void unlockAudio()
        onOpen(lesson, { autoStart: true, perform: true, tempoPct })
      }} />

      <section className="library-tools" aria-labelledby="library-title">
        <div className="library-heading">
          <div>
            <span className="kicker muted">The collection</span>
            <h2 id="library-title">Find your next groove</h2>
          </div>
          <span className="library-count muted" role="status">{filtered.length} {filtered.length === 1 ? 'lesson' : 'lessons'} · {filteredGuides.length} {filteredGuides.length === 1 ? 'guide' : 'guides'}</span>
        </div>
        <div className="library-search-row">
          <div className="library-search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg>
            <input ref={searchInput} type="search" aria-label="Search lessons and guides" aria-keyshortcuts="/" placeholder="Search title, genre or course…" value={filters.query}
              onChange={(event) => onFiltersChange({ ...filters, query: event.target.value })} />
            {!filters.query && <kbd className="search-shortcut" aria-hidden="true">/</kbd>}
            {filters.query && <button className="search-clear" aria-label="Clear search" onClick={() => {
              onFiltersChange({ ...filters, query: '' })
              searchInput.current?.focus()
            }}>×</button>}
          </div>
          <label className="library-level">
            <span>Difficulty</span>
            <select aria-label="Difficulty" value={filters.level} onChange={(event) => onFiltersChange({ ...filters, level: event.target.value === 'all' ? 'all' : Number(event.target.value) })}>
              <option value="all">All levels</option>
              {levels.map((level) => <option key={level} value={level}>Level {level}</option>)}
            </select>
          </label>
        </div>
        <div className="filter-row" role="group" aria-label="Pad layout">
          {([['all', 'All pads'], [8, '8 pads · MPK Mini'], [16, '16 pads · SP-404']] as [LibraryFilters['padCount'], string][]).map(
            ([f, label]) => (
              <button key={String(f)} className={filters.padCount === f ? 'chip-btn on' : 'chip-btn'} aria-pressed={filters.padCount === f} onClick={() => onFiltersChange({ ...filters, padCount: f })}>
                {label}
              </button>
            ),
          )}
        </div>
        {hasFilters && <button className="library-reset" onClick={resetFilters}>Reset filters</button>}
      </section>

      {COURSES.map((course) => {
        const courseLessons = byCourse.get(course.id) ?? []
        const courseGuides = guidesByCourse.get(course.id) ?? []
        if (!courseLessons.length && !courseGuides.length) return null
        const cp = courseProgress(lessons.filter((l) => l.course === course.id), guides.filter((g) => g.course === course.id), progress, guideProgress)
        return (
          <section className="course" key={course.id}>
            <div className="course-head">
              <div>
                <h2 className="course-title">{course.title}</h2>
                <div className="muted">{course.blurb}</div>
              </div>
              <span className="course-count muted" title="Progress across the full course">
                {cp.done}/{cp.total} {cp.noun}
              </span>
            </div>
            <div className="course-progress" role="progressbar" aria-label={`${course.title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={cp.pct}>
              <div className={cp.pct === 100 ? 'course-progress-fill maxed' : 'course-progress-fill'} style={{ width: `${cp.pct}%` }} />
            </div>
            <div className="lesson-grid">
              {courseGuides.map((g) => {
                const gp = guideProgress[g.id]
                return (
                  <button key={g.id} className="lesson-card guide-card" onClick={() => onOpenGuide(g)}>
                    <div className="card-top">
                      <span className="guide-chip">WALKTHROUGH</span>
                      <span className="pads-chip">{g.minutes} MIN</span>
                    </div>
                    <h3>{g.title}</h3>
                    <div className="muted">{g.blurb}</div>
                    <div className="card-bottom">
                      <span className="muted">{g.steps.length} steps</span>
                      {gp?.completed ? (
                        <span className="done-badge">✓ Done</span>
                      ) : gp ? (
                        <span className="muted">step {gp.lastStep + 1}</span>
                      ) : null}
                    </div>
                  </button>
                )
              })}
              {courseLessons.map((l) => {
                const p = progress[l.id]
                return (
                  <button key={l.id} className="lesson-card" onClick={() => onOpen(l)}>
                    <div className="card-top">
                      <span className={`level-chip lv${l.level}`}>LV {l.level}</span>
                      <span className="pads-chip">{l.padCount} PADS</span>
                    </div>
                    <h3>{l.title}</h3>
                    <div className="muted">{l.genre} · {l.bpm} BPM · {l.bars} bars</div>
                    <RhythmPreview lesson={l} />
                    <div className="step-dots" aria-label={`${stepsDoneCount(l, p)} of ${l.steps.length} steps done`}>
                      {l.steps.map((st, i) => (
                        <span
                          key={i}
                          className={stepDone(l, p, i) ? 'step-dot on' : i === resumeStep(l, p) && stepsDoneCount(l, p) > 0 ? 'step-dot next' : 'step-dot'}
                          title={st.name}
                        />
                      ))}
                      {stepsDoneCount(l, p) > 0 && (p?.stars ?? 0) === 0 && (
                        <span className="muted step-dots-label">{l.steps[resumeStep(l, p)]?.name}</span>
                      )}
                    </div>
                    <div className="card-bottom">
                      <span className={(p?.stars ?? 0) >= 3 ? 'stars maxed' : 'stars'}>
                        {[1, 2, 3].map((s) => (
                          <span key={s} className={(p?.stars ?? 0) >= s ? 'star on' : 'star'}>★</span>
                        ))}
                      </span>
                      {ladderLabel(p) && <span className="ladder-chip" title="Tempo ladder: fastest 3-star Perform">{ladderLabel(p)}</span>}
                      {p && p.bestAccuracy > 0 && <span className="best muted">best {p.bestAccuracy}%</span>}
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}

      {filtered.length === 0 && filteredGuides.length === 0 && (
        <div className="library-empty">
          <h3>No matching grooves</h3>
          <p className="muted">Try a different title, genre or course, or open up your filters.</p>
          <button className="btn" onClick={resetFilters}>Show the full collection</button>
        </div>
      )}
    </div>
  )
}
