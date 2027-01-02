import { createContext, type ReactNode } from 'react'

export type ProviderDirectoryValue = {
  /** The provider at the right; null while the list of the others stands there. */
  shown: string | null
  choose: (id: string) => void
  searching: boolean
  /** Where the panels, and the providers without a sign-in, are drawn. */
  panels: HTMLElement | null
  others: HTMLElement | null
  /** Tells the page which providers are found, and which have no sign-in yet. */
  report: (id: string, state: { setup: boolean; found: boolean } | null) => void
  /** Settings, reading again and Add for the providers that have them. */
  settings: (id: string) => ReactNode
  refresh: (id: string) => ReactNode
  add: (id: string) => ReactNode
  /** Starts the sign-in that + starts, for a row that offers it. */
  signInNew: (provider: 'claude' | 'codex') => {
    start: (why?: { takePart: boolean }) => void
    disabled: boolean
  }
  signIn: (id: string) => ReactNode
  revealAddition: (id: string) => void
}

export const ProviderDirectory = createContext<ProviderDirectoryValue | null>(null)
