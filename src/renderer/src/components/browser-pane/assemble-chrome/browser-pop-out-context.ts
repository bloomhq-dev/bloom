import { createContext } from 'react'

/** Puts the page in a window over the app; null where it is in a window already. */
export const BrowserPopOutContext = createContext<(() => void) | null>(null)
