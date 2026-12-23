import type { Lesson, LessonProgress } from '../engine/types'
import { todayKey } from './dates'

/** Next lesson that still wants stars, preferring the current course. */
export function recommendLesson(
  lessons: Lesson[],
  progress: Record<string, LessonProgress>,
  lastId: string | null,
): Lesson {
  if (lastId) {
    const last = lessons.find((l) => l.id === lastId)
    if (last && (progress[last.id]?.stars ?? 0) < 3) return last
    if (last) {
      const same = lessons.filter((l) => l.course === last.course)
      const idx = same.findIndex((l) => l.id === last.id)
      const next = same.slice(idx + 1).find((l) => (progress[l.id]?.stars ?? 0) < 3)
      if (next) return next
    }
  }
  return lessons.find((l) => (progress[l.id]?.stars ?? 0) < 3) ?? lessons[0]
}

export function nextInCourse(
  lessons: Lesson[],
  current: Lesson,
  progress: Record<string, LessonProgress>,
): Lesson | null {
  const same = lessons.filter((l) => l.course === current.course)
  const idx = same.findIndex((l) => l.id === current.id)
  if (idx < 0) return null
  return same.slice(idx + 1).find((l) => (progress[l.id]?.stars ?? 0) < 3) ?? same[idx + 1] ?? null
}

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** MIDI Learn replaces the factory layout. A library filter can further narrow it. */
export function dailyPadLimit(
  filter: 'all' | 8 | 16,
  factoryPads: 8 | 16 | undefined,
  learnedMap: Record<string, number> | null,
): 8 | 16 {
  if (filter === 8) return 8
  if (learnedMap) return Object.values(learnedMap).some((pad) => pad > 8) ? 16 : 8
  return factoryPads ?? 16
}

/**
 * One lesson a day, drawn from the player's current difficulty band so the
 * challenge is a stretch rather than a random level-6 chart on day one.
 */
export function dailyLesson(
  lessons: Lesson[],
  progress: Record<string, LessonProgress>,
  maxPads: 8 | 16 = 16,
  today = todayKey(),
): Lesson {
  const started = lessons.filter((l) => (progress[l.id]?.stars ?? 0) > 0)
  const cap = started.length ? Math.max(...started.map((l) => l.level)) + 1 : 2
  const pool = lessons.filter((l) => l.level <= cap && l.padCount <= maxPads)
  if (pool.length === 0) return lessons.find((l) => l.padCount <= maxPads) ?? lessons[0]
  return pool[hash(today + ':padlab') % pool.length]
}

/** Oldest → today: whether that local day had any saved session. */
export function weekDots(week: Record<string, number>, today = new Date()): boolean[] {
  const dots: boolean[] = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    dots.push((week[todayKey(d)] ?? 0) > 0)
  }
  return dots
}

/** Whether step `i` of a lesson is done: practice steps via stepsDone, the final step via stars. */
export function stepDone(lesson: Lesson, p: LessonProgress | undefined, i: number): boolean {
  if (i === lesson.steps.length - 1) return (p?.stars ?? 0) > 0
  return p?.stepsDone?.includes(i) ?? false
}

/** Number of steps done, out of lesson.steps.length. */
export function stepsDoneCount(lesson: Lesson, p: LessonProgress | undefined): number {
  let n = 0
  for (let i = 0; i < lesson.steps.length; i++) if (stepDone(lesson, p, i)) n++
  return n
}

/**
 * Where to open a lesson: the first step not yet done. A lesson whose every
 * step is done (Perform cleared) opens straight on Perform, since that is the
 * step that still pays stars.
 */
export function resumeStep(lesson: Lesson, p: LessonProgress | undefined): number {
  for (let i = 0; i < lesson.steps.length; i++) {
    if (!stepDone(lesson, p, i)) return i
  }
  return lesson.steps.length - 1
}

/** Tempo at or above which a Perform run counts: stars, streak, daily, ladder. */
export const FULL_TEMPO_PCT = 100

/**
 * Whether a finished run is scored toward saved progress. Only the Perform
 * step counts, and only at full tempo or faster: a slowed-down Perform is
 * practice and must not mint stars the chart was never played for.
 */
export function performScored(isLastStep: boolean, tempoPct: number): boolean {
  return isLastStep && tempoPct >= FULL_TEMPO_PCT
}
