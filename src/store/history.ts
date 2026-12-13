import type { DailyModifierId } from '../lib/daily'
import { LADDER_RUNGS } from '../lib/ladder'

const KEY = 'padlab-history-v1'
const RUN_PREFIX = 'padlab-history-run:'
export const HISTORY_LIMIT = 60
const VARIANTS: DailyModifierId[] = ['standard', 'tempo-up', 'clean', 'fade', 'tight']
const TEMPOS: readonly number[] = [100, ...LADDER_RUNGS]

/** Full-chart Play runs only. Practice, focus drills and aborted runs never enter this history. */
export interface PerformanceRun {
  id?: string
  lessonId: string
  completedAt: string
  tempoPct: number
  variant: DailyModifierId
  accuracy: number
  maxCombo: number
  misses: number
  total: number
}

function integer(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
}

function sanitizeHistory(value: unknown): PerformanceRun[] {
  if (!Array.isArray(value)) return []
  const runs: PerformanceRun[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const r = item as Record<string, unknown>
    if (typeof r.lessonId !== 'string' || !r.lessonId || r.lessonId.length > 200
      || typeof r.completedAt !== 'string' || !Number.isFinite(Date.parse(r.completedAt))
      || !integer(r.tempoPct, 100, 120) || !TEMPOS.includes(r.tempoPct) || !VARIANTS.includes(r.variant as DailyModifierId)
      || !integer(r.accuracy, 0, 100) || !integer(r.total, 1, 100_000)
      || !integer(r.maxCombo, 0, r.total) || !integer(r.misses, 0, r.total)) continue
    runs.push({
      ...(typeof r.id === 'string' && r.id.length > 0 && r.id.length <= 100 ? { id: r.id } : {}),
      lessonId: r.lessonId,
      completedAt: new Date(r.completedAt).toISOString(),
      tempoPct: r.tempoPct,
      variant: r.variant as DailyModifierId,
      accuracy: r.accuracy,
      maxCombo: r.maxCombo,
      misses: r.misses,
      total: r.total,
    })
  }
  return runs.sort((a, b) => a.completedAt.localeCompare(b.completedAt)).slice(-HISTORY_LIMIT)
}

export function loadHistory(): PerformanceRun[] {
  try {
    if (typeof localStorage === 'undefined') return []
    const runs: PerformanceRun[] = []
    try { runs.push(...sanitizeHistory(JSON.parse(localStorage.getItem(KEY) ?? 'null'))) } catch { /* legacy data */ }
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(RUN_PREFIX)) continue
      try { runs.push(...sanitizeHistory([JSON.parse(localStorage.getItem(key) ?? 'null')])) } catch { /* ignore one damaged record */ }
    }
    return recentRuns(runs)
  } catch {
    return []
  }
}

/** Compare the same chart, tempo and daily rules; a slow or easier run is never an improvement. */
export function comparableRuns(history: PerformanceRun[], run: Pick<PerformanceRun, 'lessonId' | 'tempoPct' | 'variant' | 'total'>): PerformanceRun[] {
  return history.filter((r) => r.lessonId === run.lessonId && r.tempoPct === run.tempoPct
    && r.variant === run.variant && r.total === run.total)
}

function runKey(run: PerformanceRun): string {
  // Records created before run IDs retain a deterministic identity through migration.
  return RUN_PREFIX + (run.id ?? JSON.stringify([run.lessonId, run.completedAt, run.tempoPct, run.variant,
    run.accuracy, run.maxCombo, run.misses, run.total]))
}

function recentRuns(runs: PerformanceRun[]): PerformanceRun[] {
  return sanitizeHistory([...new Map(runs.map(run => [runKey(run), run])).values()])
}

export function savePerformance(run: PerformanceRun, history: PerformanceRun[]): PerformanceRun[] {
  const next = recentRuns([...loadHistory(), ...history, run])
  try {
    // Independent runs have different keys even when two tabs finish simultaneously.
    const keep = new Set(next.map(runKey))
    for (const entry of next) {
      const key = runKey(entry)
      if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(entry))
    }
    // Never prune a concurrent run that is newer than this tab's retention window.
    if (next.length === HISTORY_LIMIT) {
      const expired: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (!key?.startsWith(RUN_PREFIX) || keep.has(key)) continue
        const entry = JSON.parse(localStorage.getItem(key) ?? 'null')
        if (entry?.completedAt < next[0].completedAt) expired.push(key)
      }
      for (const key of expired) localStorage.removeItem(key)
    }
    localStorage.removeItem(KEY)
  } catch {
    // Keep the current visit's history usable when browser storage is unavailable.
  }
  return next
}
