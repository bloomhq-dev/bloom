import { useSyncExternalStore } from 'react'
import type { HourCycle } from '#shared/i18n/system-hour-cycle'

let known: HourCycle | undefined
let asked = false
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!asked) {
    asked = true
    void window.api?.app
      ?.getSystemHourCycle?.()
      .then((hourCycle) => {
        known = hourCycle
        listeners.forEach((each) => each())
      })
      .catch((error: unknown) => console.error('Failed to read the clock style:', error))
  }
  return () => void listeners.delete(listener)
}

/** Whether this computer writes 15:05 or 3:05 PM; undefined until it says, and in the web client. */
export function useSystemHourCycle(): HourCycle | undefined {
  return useSyncExternalStore(subscribe, () => known)
}
