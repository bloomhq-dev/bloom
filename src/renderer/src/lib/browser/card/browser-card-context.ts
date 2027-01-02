import { createContext } from 'react'

export type BrowserCardControls = {
  worktreeId: string
  tabId: string
  /** An agent is at work and the person watches: the page's own controls wait until they take over. */
  watchOnly: boolean
}

/** Set for a page in a tab or split that could go to the card. */
export const ShowInBrowserCardContext = createContext<{ id: string; worktreeId: string } | null>(
  null
)

/** Set for a page that is drawn in the Browser card of the right sidebar. */
export const BrowserCardContext = createContext<BrowserCardControls | null>(null)
