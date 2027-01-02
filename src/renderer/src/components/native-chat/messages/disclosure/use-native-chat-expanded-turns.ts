import { useCallback } from 'react'
import {
  KEPT_TRANSCRIPTS_PER_TAB,
  useNativeChatViewState
} from '../../pane/ownership/native-chat-view-memory'
import {
  reconcileNativeChatExpandedKeys,
  toggleNativeChatExpandedKey,
  type NativeChatExpandedKeyAlias,
  type NativeChatExpandedKeyAliases
} from './native-chat-expanded-keys'

const NO_EXPANDED_TURNS: ReadonlySet<string> = new Set()

/** A transcript's turns the reader opened, or in `folded-cards` folded, kept with its chat tab so a released view returns with them. */
export function useNativeChatExpandedTurns(
  transcriptKey: string,
  slot: 'expanded-turns' | 'folded-cards' = 'expanded-turns'
): [
  ReadonlySet<string>,
  (turnKey: string, aliases?: NativeChatExpandedKeyAliases) => void,
  (turnKey: string) => void,
  (aliases: readonly NativeChatExpandedKeyAlias[]) => void
] {
  const [expanded, setExpanded] = useNativeChatViewState(
    `${slot}:${transcriptKey}`,
    NO_EXPANDED_TURNS,
    KEPT_TRANSCRIPTS_PER_TAB
  )
  const toggle = useCallback(
    (turnKey: string, aliases?: NativeChatExpandedKeyAliases) => {
      const resolved = typeof aliases === 'function' ? aliases() : aliases
      setExpanded((current) => toggleNativeChatExpandedKey(current, turnKey, resolved))
    },
    [setExpanded]
  )
  const expand = useCallback(
    (turnKey: string) =>
      setExpanded((current) =>
        current.has(turnKey) ? current : toggleNativeChatExpandedKey(current, turnKey)
      ),
    [setExpanded]
  )
  const reconcile = useCallback(
    (aliases: readonly NativeChatExpandedKeyAlias[]) =>
      setExpanded((current) => reconcileNativeChatExpandedKeys(current, aliases)),
    [setExpanded]
  )
  return [expanded, toggle, expand, reconcile]
}
