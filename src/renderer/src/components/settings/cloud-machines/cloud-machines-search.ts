import type { Translate } from '@/i18n/use-translate'

export const cloudMachinesDescription = (t: Translate): string =>
  t(
    'cloudMachines.settings.description',
    'Let workers run side by side, each on a machine of its own at another company.'
  )
