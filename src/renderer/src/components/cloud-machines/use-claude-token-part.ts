import { useEffect, useRef, useState } from 'react'
import {
  endPrivateSteps,
  isPrivateTerminalAt,
  usePrivateTerminal
} from './private-terminal/private-terminal'

export type ClaudeTokenPart = {
  isOpen: boolean
  setIsOpen: (open: boolean) => void
  /** A new token took the place of one that was there, just now and from here. */
  isReplaced: boolean
}

/** The steps of one card or page. They close when InstaBox first says that a token is there; with one that was
 *  there before, only once the third command ended well. */
export function useClaudeTokenPart(place: string, isThere: boolean | null): ClaudeTokenPart {
  // A chat takes the card off the page and back while its terminal runs on.
  const [isOpen, setIsOpen] = useState(() => isPrivateTerminalAt(place))
  const [isReplaced, setIsReplaced] = useState(false)
  const isKept = usePrivateTerminal().done.includes('keep')
  const wasMissing = useRef(false)
  useEffect(() => {
    if (isThere === false) {
      wasMissing.current = true
    } else if (isThere && (isKept || wasMissing.current)) {
      setIsReplaced(!wasMissing.current)
      wasMissing.current = false
      setIsOpen(false)
      endPrivateSteps()
    }
  }, [isThere, isKept])
  return { isOpen, setIsOpen, isReplaced }
}
