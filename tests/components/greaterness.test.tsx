/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'

vi.mock('../../src/audio/audio', () => ({
  unlockAudio: vi.fn(),
  setMasterVolume: vi.fn(),
  getAudioContext: () => ({ currentTime: 10, state: 'running' }),
  getMaster: vi.fn(),
}))

vi.mock('../../src/audio/drumSynth', () => ({
  playSound: vi.fn(),
  playClick: vi.fn(),
}))

import { LessonPlayer } from '../../src/components/LessonPlayer'
import { GuideViewer } from '../../src/components/GuideViewer'
import { PadGrid } from '../../src/components/PadGrid'
import { PlayerRuntime } from '../../src/engine/player'
import { LESSONS } from '../../src/lessons'
import { GUIDES } from '../../src/guides'
import type { Profile } from '../../src/store/profile'

const mockProfile: Profile = {
  xp: 0,
  streak: 0,
  longestStreak: 0,
  lastGoalDate: null,
  lastLessonId: null,
  notesHit: 0,
  sessions: 0,
  secondsPracticed: 0,
  dailyXp: 0,
  dailyXpDate: null,
  dailyChallengeDone: false,
  dailyChallengeDate: null,
  badges: [],
  week: {},
  freezes: 0,
  freezesEarned: 0,
}

describe('Greater-ness pass polish features', () => {
  let root: Root
  let host: HTMLDivElement

  beforeEach(() => {
    localStorage.clear()
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
      measureText: () => ({ width: 0 }),
      save: vi.fn(),
      restore: vi.fn(),
      roundRect: vi.fn(),
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver
    }
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    localStorage.clear()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  async function renderPlayer(padCount: 8 | 16, autoStart = false) {
    vi.useFakeTimers()
    await act(async () => {
      root.render(createElement(LessonPlayer, {
        lesson: LESSONS.find((lesson) => lesson.padCount === padCount)!,
        autoStart, startAtPerform: true,
        settings: { latencyMs: 20, volume: 0.9, metronome: true },
        profile: mockProfile,
        history: [],
        onHistory: vi.fn(),
        onExit: vi.fn(),
        onProgressChange: vi.fn(),
        onProfile: vi.fn(),
        onOpenLesson: vi.fn(),
      }))
    })
  }

  function press(key: string, init: KeyboardEventInit = {}, consumed = false) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
    if (consumed) event.preventDefault()
    act(() => { document.body.dispatchEvent(event) })
    return event
  }

  it('cycles playback mode when M is pressed in LessonPlayer', async () => {
    await renderPlayer(8)
    const segmented = host.querySelector('.segmented')!
    expect(segmented.querySelector('[aria-pressed="true"]')?.textContent).toBe('Listen')

    press('m')
    expect(segmented.querySelector('[aria-pressed="true"]')?.textContent).toBe('Practice')

    press('m')
    expect(segmented.querySelector('[aria-pressed="true"]')?.textContent).toBe('Play')
  })

  it.each([8, 16] as const)('routes all %i pads without triggering player commands', async (padCount) => {
    const hits = vi.spyOn(PlayerRuntime.prototype, 'handlePad')
    const toggle = vi.spyOn(PlayerRuntime.prototype, 'setMetronome')
    await renderPlayer(padCount, true)
    for (const key of 'zxcvasdfqwer1234'.slice(0, padCount)) {
      expect(press(key).defaultPrevented).toBe(true)
      expect(host.querySelector('.focus-toggle')!.getAttribute('aria-pressed')).toBe('false')
    }
    expect(hits.mock.calls.map(([pad]) => pad)).toEqual(Array.from({ length: padCount }, (_, i) => i + 1))
    expect(toggle).not.toHaveBeenCalled()
  })

  it('toggles Click with K and Focus view with H without submitting hits', async () => {
    const hits = vi.spyOn(PlayerRuntime.prototype, 'handlePad')
    const toggle = vi.spyOn(PlayerRuntime.prototype, 'setMetronome')
    await renderPlayer(16, true)
    const click = host.querySelector('[aria-keyshortcuts="K"]')!
    const focus = host.querySelector('[aria-keyshortcuts="H"]')!
    press('k')
    expect(toggle).toHaveBeenCalledWith(false)
    expect(click.getAttribute('aria-pressed')).toBe('false')
    expect(focus.getAttribute('aria-pressed')).toBe('false')
    press('h')
    expect(focus.getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('.player')!.classList.contains('is-focused')).toBe(true)
    press('k')
    press('h')
    expect(toggle).toHaveBeenLastCalledWith(true)
    expect(click.getAttribute('aria-pressed')).toBe('true')
    expect(focus.getAttribute('aria-pressed')).toBe('false')
    expect(hits).not.toHaveBeenCalled()
  })

  it('leaves modified, repeated, composing and previously handled keys alone', async () => {
    const hits = vi.spyOn(PlayerRuntime.prototype, 'handlePad')
    const toggle = vi.spyOn(PlayerRuntime.prototype, 'setMetronome')
    await renderPlayer(16, true)
    for (const key of ['c', 'f', 'k', 'h', 'm', '[', ' ']) {
      for (const flag of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey', 'repeat', 'isComposing']) {
        expect(press(key, { [flag]: true }).defaultPrevented).toBe(false)
      }
      press(key, {}, true)
    }
    expect(hits).not.toHaveBeenCalled()
    expect(toggle).not.toHaveBeenCalled()
    expect(host.querySelector('.focus-toggle')!.getAttribute('aria-pressed')).toBe('false')
    expect(host.querySelector('.player-controls .stop')).toBeTruthy()
  })

  it('renders progressbar accessibility attributes in GuideViewer', async () => {
    await act(async () => {
      root.render(createElement(GuideViewer, {
        guide: GUIDES[0],
        onExit: vi.fn(),
        onProgressChange: vi.fn(),
      }))
    })

    const progressbar = host.querySelector('[role="progressbar"]')!
    expect(progressbar.getAttribute('aria-valuenow')).toBe('1')
    expect(progressbar.getAttribute('aria-valuemax')).toBe(String(GUIDES[0].steps.length))
  })

  it('renders descriptive titles on PadGrid pad buttons', async () => {
    await act(async () => {
      root.render(createElement(PadGrid, {
        padCount: 8,
        lesson: LESSONS[0],
      }))
    })

    const firstPad = host.querySelector('button[data-pad="1"]')!
    expect(firstPad.getAttribute('title')).toContain('Pad 1')
  })
})
