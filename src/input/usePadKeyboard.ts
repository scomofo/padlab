import { useEffect } from 'react'
import { KEY_TO_PAD, padBus } from './inputBus'
import { unlockAudio } from '../audio/audio'

/** Only unclaimed, unmodified keystrokes outside editors can play pads or control a lesson. */
export function isPlayerKey(ev: KeyboardEvent): boolean {
  if (ev.defaultPrevented || ev.repeat || ev.isComposing || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return false
  const target = ev.target
  return !(target instanceof HTMLElement && (target.isContentEditable || target.closest('input, select, textarea, [contenteditable="true"]')))
}

/** Mounts the computer-keyboard pad mapping for pads 1..maxPad. */
export function usePadKeyboard(maxPad: number, enabled = true): void {
  useEffect(() => {
    if (!enabled) return
    const down = (ev: KeyboardEvent) => {
      if (!isPlayerKey(ev)) return
      const pad = KEY_TO_PAD[ev.key.toLowerCase()]
      if (!pad || pad > maxPad) return
      ev.preventDefault()
      unlockAudio()
      padBus.emit({ pad, velocity: 100, source: 'keyboard', timeStamp: ev.timeStamp })
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [maxPad, enabled])
}
