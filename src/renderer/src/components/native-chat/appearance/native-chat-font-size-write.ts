import { dispatchZoomLevelChanged } from '@/app-shell/chrome/zoom-events'
import { isMainWindow } from '@/lib/workspace/ownership/window-ownership-client'
import {
  DEFAULT_NATIVE_CHAT_FONT_SIZE,
  MAX_NATIVE_CHAT_FONT_SIZE,
  MIN_NATIVE_CHAT_FONT_SIZE,
  resolveNativeChatAppearanceSettings,
  stepNativeChatFontSize
} from '#shared/native-chat/settings/native-chat-appearance-settings'
import type { UIZoomDirection } from '#shared/app-lifecycle/windows/ui-zoom-level'
import { useAppStore } from '../../../store/index'
import {
  chatFontSizeForAction,
  nativeChatOwnsFontZoom,
  type ChatFontSizeAction
} from './native-chat-font-size'
import { writeNativeChatAppearance } from './native-chat-appearance-write'

export function writeNativeChatFontSize(action: Exclude<ChatFontSizeAction, null>): Promise<void> {
  if (!isMainWindow()) {
    const state = useAppStore.getState()
    const appearance = state.settings?.nativeChatAppearance
    if (!nativeChatOwnsFontZoom(appearance)) {
      return Promise.resolve()
    }
    const current =
      state.nativeChatFontSize ?? resolveNativeChatAppearanceSettings(appearance).fontSize
    const next =
      action === 'reset'
        ? DEFAULT_NATIVE_CHAT_FONT_SIZE
        : stepNativeChatFontSize(current, action === 'increase' ? 'in' : 'out')
    if (next === current && state.nativeChatFontSize === next) {
      return Promise.resolve()
    }
    state.setNativeChatFontSize(next)
    return window.api.ui.set({ nativeChatFontSize: next })
  }
  return writeNativeChatAppearance((appearance) => {
    const next = chatFontSizeForAction(appearance, action)

    return next
  })
}

/** One zoom chord on the chat: steps the text size, then shows what it became. */
export function zoomNativeChatFontSize(direction: UIZoomDirection): void {
  const action = direction === 'in' ? 'increase' : direction === 'out' ? 'decrease' : 'reset'
  void writeNativeChatFontSize(action).then(() => {
    const { settings, nativeChatFontSize } = useAppStore.getState()
    const size =
      (isMainWindow() ? null : nativeChatFontSize) ??
      resolveNativeChatAppearanceSettings(settings?.nativeChatAppearance).fontSize
    dispatchZoomLevelChanged({
      type: 'chat',
      percent: Math.round((size / DEFAULT_NATIVE_CHAT_FONT_SIZE) * 100),
      canZoomIn: size < MAX_NATIVE_CHAT_FONT_SIZE,
      canZoomOut: size > MIN_NATIVE_CHAT_FONT_SIZE,
      zoom: zoomNativeChatFontSize
    })
  })
}
