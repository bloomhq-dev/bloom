import type { ITheme } from '@xterm/xterm'
import { composeActiveTerminalTheme } from '@/components/terminal-pane/appearance/terminal-appearance'
import {
  resolveAppearanceMinimumContrastRatio,
  resolveEffectiveTerminalAppearance,
  terminalSettingsUnderForcedColors,
  type EffectiveTerminalAppearance
} from '@/lib/terminal/appearance/terminal-theme'
import type { ForcedColorsPalette } from '@/lib/terminal/appearance/forced-colors-terminal-theme'
import type { GlobalSettings } from '#shared/settings/global-settings-types'

type StandaloneTerminalColors = {
  theme: ITheme | null
  appearance: Pick<EffectiveTerminalAppearance, 'mode' | 'forcedColors'>
  minimumContrastRatio: number
}

/** The colours of the person's terminals, for one outside the panes. */
export function resolveStandaloneTerminalColors(
  settings: GlobalSettings | null,
  systemPrefersDark: boolean,
  forcedColors: ForcedColorsPalette | null
): StandaloneTerminalColors {
  if (!settings) {
    const appearance = { mode: 'dark', forcedColors: false } as const
    return {
      theme: null,
      appearance,
      minimumContrastRatio: resolveAppearanceMinimumContrastRatio(appearance, undefined, undefined)
    }
  }
  const appearance = resolveEffectiveTerminalAppearance(settings, systemPrefersDark, forcedColors)
  const theme = composeActiveTerminalTheme(
    appearance.theme,
    terminalSettingsUnderForcedColors(settings, appearance)
  )
  return {
    theme,
    appearance,
    minimumContrastRatio: resolveAppearanceMinimumContrastRatio(
      appearance,
      theme?.background,
      settings.terminalMinimumContrastRatio
    )
  }
}
