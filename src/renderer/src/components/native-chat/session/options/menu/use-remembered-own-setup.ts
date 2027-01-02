import { useCallback, useEffect, useRef } from 'react'
import type { ChatCareDial } from '@/components/care-dial/chat-care-dial'
import type { OwnSetup, OwnSetupsControl } from '@/components/care-dial/own-setups'
import type { CareAgent } from '#shared/care-dial/care-dial'

/** Notes that the person chose for this agent themselves, and keeps what the chat then really runs. */
export function useOwnPickNote(): {
  note: (agent: CareAgent) => void
  picked: React.RefObject<CareAgent | null>
} {
  const picked = useRef<CareAgent | null>(null)
  const note = useCallback((agent: CareAgent) => {
    picked.current = agent
  }, [])
  return { note, picked }
}

/** Why after the pick and not with it: its parts arrive one by one, and a refused one never does. */
export function useRememberedOwnSetup(
  picked: React.RefObject<CareAgent | null>,
  care: ChatCareDial | null,
  own: OwnSetupsControl | undefined
): void {
  const ownNow = care?.ownNow ?? null
  const agent = ownNow?.agent
  const setup = ownNow && JSON.stringify(ownNow.setup)
  const onStep = care !== null && care.step !== null
  const remember = own?.remember
  useEffect(() => {
    if (onStep) {
      picked.current = null
    } else if (agent && setup && picked.current === agent) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: written by the line above that reads ownNow.
      remember?.(agent, JSON.parse(setup) as OwnSetup)
    }
  }, [picked, onStep, agent, setup, remember])
}
