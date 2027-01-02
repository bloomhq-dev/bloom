import { createContext, type ReactNode } from 'react'

/** What a card adds to its own three-dots menu, whoever renders that menu. */
export const AccountCardDetails = createContext<{ identity: string; content: ReactNode } | null>(
  null
)

export type AccountOrderMoves = {
  disabled: boolean
  moveUp?: () => void
  moveDown?: () => void
}

/** Moving a row one place, for the rows of a list with an order. */
export const AccountOrderMovesContext = createContext<AccountOrderMoves | null>(null)
