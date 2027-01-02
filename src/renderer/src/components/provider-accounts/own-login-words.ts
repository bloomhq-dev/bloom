import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import type { Translate } from '@/i18n/use-translate'

/** At the start of a sentence, and inside one. */
export type OwnLoginWords = { start: string; inside: string }

/** The login the agent's own program has; `host` names another computer or a WSL distro. */
export function ownLoginWordsOn(host: string | null, t: Translate): OwnLoginWords {
  if (host !== null) {
    return {
      start: t('accounts.ownLogin.ofHostStart', 'The own login of {{host}}', { host }),
      inside: t('accounts.ownLogin.ofHost', 'the own login of {{host}}', { host })
    }
  }
  return getRendererAppPlatform() === 'darwin'
    ? {
        start: t('accounts.ownLogin.macStart', "This Mac's own login"),
        inside: t('accounts.ownLogin.mac', "this Mac's own login")
      }
    : {
        start: t('accounts.ownLogin.computerStart', "This computer's own login"),
        inside: t('accounts.ownLogin.computer', "this computer's own login")
      }
}
