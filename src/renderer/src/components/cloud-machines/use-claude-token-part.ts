import { useEffect, useRef, useState } from 'react'
import {
  endPrivateSteps,
  isPrivateTerminalAt,
  usePrivateTerminal
} from './private-terminal/private-terminal'

export type ClaudeTokenPart = {
  isOpen: boolean
  setIsOpen: (open: boolean) => void
  /** A new token took the place of one that was there, while this stood on the page. */
  isReplaced: boolean
}

/** The steps of one card or page. They close when InstaBox first says that a token is there; with one that was
 *  there before, only once the third command ended well. */
export function useClaudeTokenPart(place: string, isThere: boolean | null): ClaudeTokenPart {
  const { done, ends, replaced } = usePrivateTerminal()
  const [shownAt] = useState(ends)
  // Every end closes what was opened before it. A chat takes the card off the page and back while its terminal runs.
  const [openedAt, setOpenedAt] = useState(() => (isPrivateTerminalAt(place) ? ends : null))
  const isKept = done.includes('keep')
  const wasMissing = useRef(false)
  useEffect(() => {
    if (isThere === false) {
      wasMissing.current = true
    } else if (isThere && (isKept || wasMissing.current)) {
      endPrivateSteps(!wasMissing.current)
      wasMissing.current = false
    }
  }, [isThere, isKept])
  return {
    isOpen: openedAt === ends,
    setIsOpen: (open) => setOpenedAt(open ? ends : null),
    isReplaced: replaced && ends > shownAt
  }
}
