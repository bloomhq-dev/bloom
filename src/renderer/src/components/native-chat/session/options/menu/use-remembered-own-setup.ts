import { useCallback, useEffect, useRef } from 'react'
import type { ChatCareDial } from '@/components/care-dial/chat-care-dial'
import type { OwnSetup, OwnSetupsControl } from '@/components/care-dial/own-setups'
import type { CareAgent } from '#shared/care-dial/care-dial'

type OwnPickNote = {
  note: (agent: CareAgent | null) => void
  noted: () => CareAgent | null
}

/** Notes that the person chose for this agent themselves. */
export function useOwnPickNote(): OwnPickNote {
  const picked = useRef<CareAgent | null>(null)
  const note = useCallback((agent: CareAgent | null) => {
    picked.current = agent
  }, [])
  const noted = useCallback(() => picked.current, [])
  return { note, noted }
}

/** Keeps what the chat then really runs. Why after the pick and not with it: its parts arrive one by one, and a refused one never does. */
export function useRememberedOwnSetup(
  { note, noted }: OwnPickNote,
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
      note(null)
    } else if (agent && setup && noted() === agent) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: written by the line above that reads ownNow.
      remember?.(agent, JSON.parse(setup) as OwnSetup)
    }
  }, [note, noted, onStep, agent, setup, remember])
}
