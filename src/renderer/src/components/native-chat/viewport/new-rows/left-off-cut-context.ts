import { createContext } from 'react'

/** The answer that was being written when the reader left, and how much of it they saw. */
export type NativeChatLeftOffCutMark = {
  messageId: string
  blocks: number
  at: number
  leaving?: boolean
}

export const NativeChatLeftOffCutContext = createContext<NativeChatLeftOffCutMark | null>(null)
