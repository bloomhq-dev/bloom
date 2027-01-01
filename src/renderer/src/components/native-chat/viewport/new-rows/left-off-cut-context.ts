import { createContext } from 'react'

/** The answer that was being written at the person's place, and how much of it they saw. */
export type NativeChatLeftOffCutMark = {
  messageId: string
  blocks: number
  at: number
  done?: boolean
}

export const NativeChatLeftOffCutContext = createContext<NativeChatLeftOffCutMark | null>(null)
