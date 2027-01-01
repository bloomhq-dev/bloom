import { useImperativeHandle, type RefObject } from 'react'
import { useBotFolderActions, type BotFolderActions } from './use-pin-keys'

/** Folders are made from the + menu, which stands outside their provider. */
export function FolderActions({ ref }: { ref: RefObject<BotFolderActions | null> }): null {
  const actions = useBotFolderActions()
  useImperativeHandle(ref, () => actions)
  return null
}
