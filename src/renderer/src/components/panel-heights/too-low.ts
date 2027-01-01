import type { Translate } from '@/i18n/use-translate'

/** Why an open panel shows folded. */
export const tooLow = (t: Translate): string =>
  t('studio.panelTooLow', 'The window is too low to show this panel')
