import { getEffectiveKeybindingsForAction } from '#shared/keybindings/effective'
import { keybindingMatchesInput } from '#shared/keybindings/matching-input'
import { platformModifiers } from '#shared/keybindings/matching-key'
import { parseKeybinding } from '#shared/keybindings/parser'
import type { KeybindingActionId, KeybindingOverrides } from '#shared/keybindings/types'
import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'

const PUNCTUATION: Record<string, [key: string, code: string]> = {
  BracketLeft: ['[', 'BracketLeft'],
  BracketRight: [']', 'BracketRight'],
  Minus: ['-', 'Minus'],
  Underscore: ['_', 'Minus'],
  Equal: ['=', 'Equal'],
  Plus: ['+', 'Equal'],
  Comma: [',', 'Comma'],
  Period: ['.', 'Period'],
  Slash: ['/', 'Slash'],
  Backslash: ['\\', 'Backslash'],
  Semicolon: [';', 'Semicolon'],
  Quote: ["'", 'Quote'],
  Backquote: ['`', 'Backquote'],
  Space: [' ', 'Space']
}

/** The key press of an action's first shortcut, or null when it has none that can be pressed for the person. */
export function shortcutKeyDown(
  actionId: KeybindingActionId,
  keybindings: KeybindingOverrides | undefined
): KeyboardEvent | null {
  const platform = getShortcutPlatform()
  for (const binding of getEffectiveKeybindingsForAction(actionId, platform, keybindings)) {
    const parsed = parseKeybinding(binding)
    if (!parsed || parsed.doubleTapModifier) {
      continue
    }
    const { key: token } = parsed
    const [key, code] =
      PUNCTUATION[token] ??
      (/^[A-Z]$/.test(token)
        ? [parsed.shift ? token : token.toLowerCase(), `Key${token}`]
        : /^[0-9]$/.test(token)
          ? [token, `Digit${token}`]
          : [token, token])
    const modifiers = platformModifiers(parsed, platform)
    const event = new KeyboardEvent('keydown', {
      key,
      code,
      metaKey: modifiers.meta,
      ctrlKey: modifiers.control,
      altKey: modifiers.alt,
      shiftKey: modifiers.shift,
      bubbles: true,
      cancelable: true,
      composed: true
    })
    if (keybindingMatchesInput(binding, event, platform)) {
      return event
    }
  }
  return null
}

/** Presses the action's shortcut where the keyboard is, so its own handler runs with its own checks. */
export function replayShortcut(
  actionId: KeybindingActionId,
  keybindings: KeybindingOverrides | undefined
): void {
  const event = shortcutKeyDown(actionId, keybindings)
  if (event) {
    ;(document.activeElement ?? document.body).dispatchEvent(event)
  }
}
