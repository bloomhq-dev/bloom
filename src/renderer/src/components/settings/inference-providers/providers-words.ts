import type { Translate } from '@/i18n/use-translate'

export const providersDescription = (t: Translate): string =>
  t(
    'settings.providers.about',
    'Who runs the model; OpenCode is the program that asks. When one fails or is out of credit, the work stops and says so. Bloom never goes on with another.'
  )
