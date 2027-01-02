import { formatUiRelativeTime } from '@/i18n/relative-time-format'
import type { Translate } from '@/i18n/use-translate'
import type { InferenceProvider } from '#shared/inference-providers/inference-providers'
import type {
  ProviderAccountState,
  ProviderHealth,
  ProviderLimit,
  ProviderTest
} from '#shared/inference-providers/provider-accounts'
import {
  needsPerson,
  type ProviderAccountView,
  type ProviderComputer
} from './provider-account-view'

export type ProviderWording = { t: Translate; locale: string; now: number }

const ago = (at: number, { locale, now }: ProviderWording): string =>
  formatUiRelativeTime(Math.min(at - now, 0), locale, now)

const money = (usd: number, locale: string): string =>
  new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    maximumSignificantDigits: usd > 0 && usd < 0.01 ? 2 : undefined
  }).format(usd)

function healthWords(
  { answer, at }: ProviderHealth,
  name: string,
  wording: ProviderWording
): string {
  const { t } = wording
  const time = ago(at, wording)
  switch (answer) {
    case 'good':
      return t('settings.providers.health.good', 'Ready, checked {{time}}', { time })
    case 'reachable':
      return t(
        'settings.providers.health.reachable',
        '{{name}} answers, but does not say if the key is good. Checked {{time}}',
        { name, time }
      )
    case 'unreachable':
      return t('settings.providers.health.unreachable', '{{name}} did not answer, {{time}}', {
        name,
        time
      })
    case 'key-refused':
      return t('settings.providers.health.keyRefused', '{{name}} refused the key, {{time}}', {
        name,
        time
      })
    case 'model-missing':
      return t(
        'settings.providers.health.modelMissing',
        '{{name}} does not list the model for this key, {{time}}',
        { name, time }
      )
    case 'no-credit':
      return t('settings.providers.health.noCredit', 'Used up at {{name}}, {{time}}', {
        name,
        time
      })
    case 'busy':
      return t('settings.providers.health.busy', '{{name}} asked to wait, {{time}}', {
        name,
        time
      })
  }
}

/** What stands in the way first; only then what the last free check said. */
export function computerWords(
  { state, openCode, account }: ProviderComputer,
  name: string,
  wording: ProviderWording
): string {
  const { t } = wording
  switch (state) {
    case 'none':
      return t('settings.providers.state.none', 'No key')
    case 'unreadable':
      return t('settings.providers.state.unreadable', 'Cannot open its key. Enter it again')
    case 'older':
      return t('settings.providers.state.older', 'Needs a newer version of Bloom')
    case 'away':
      return t('settings.providers.state.notConnected', 'Not connected')
    case 'cannot-seal':
      return t(
        'settings.providers.state.cannotSeal',
        'Cannot keep a key safely, so it does not get one'
      )
    case 'reading':
      return t('settings.providers.state.reading', 'Looking…')
    case 'saved':
  }
  if (openCode?.state === 'missing') {
    return t('settings.providers.state.noOpenCode', 'Has the key, but OpenCode is not installed')
  }
  if (openCode?.state === 'old') {
    return t(
      'settings.providers.state.oldOpenCode',
      'Has the key, but OpenCode {{version}} is too old. It needs {{needed}}',
      { version: openCode.version ?? '', needed: openCode.needed }
    )
  }
  return account?.health
    ? healthWords(account.health, name, wording)
    : t('settings.providers.state.saved', 'Has the key')
}

/** What the test found. Only what the provider itself said counts as confirmed. */
function testWords(
  test: ProviderTest,
  provider: InferenceProvider,
  wording: ProviderWording
): { text: string; bad: boolean } {
  const { t, locale } = wording
  const time = ago(test.at, wording)
  const { name } = provider
  if (test.kind === 'failed') {
    return {
      text: t('settings.providers.test.failed', 'Test failed {{time}}: {{reason}}', {
        time,
        reason: test.reason
      }),
      bad: true
    }
  }
  const cost = test.costUsd === null ? '' : ` · ${money(test.costUsd, locale)}`
  switch (test.proof) {
    case 'confirmed':
      return {
        text: `${t(
          'settings.providers.test.confirmed',
          'Confirmed by {{name}}: {{model}}, {{time}}',
          {
            name,
            model: test.model ?? '',
            time
          }
        )}${cost}`,
        bad: false
      }
    case 'not-reported':
      return {
        text: `${t(
          'settings.providers.test.notReported',
          'It answered, but {{name}} does not prove which model, {{time}}',
          { name, time }
        )}${cost}`,
        bad: false
      }
    case 'different':
      return {
        text: t(
          'settings.providers.test.different',
          'Something else answered: {{what}}, {{time}}. Work on this account stops until a test is good',
          { what: [test.provider, test.model].filter(Boolean).join(', '), time }
        ),
        bad: true
      }
  }
}

/** What was found last on this computer; a stop that no test could settle says so instead. */
export function foundWords(
  computer: ProviderComputer,
  provider: InferenceProvider,
  wording: ProviderWording
): { text: string; bad: boolean } | null {
  const test = computer.account?.test
  return needsPerson(computer)
    ? {
        text: wording.t(
          'settings.providers.stopped.unproven',
          'Still stopped. Something else answered before, and {{name}} no longer says who answers',
          { name: provider.name }
        ),
        bad: true
      }
    : test
      ? testWords(test, provider, wording)
      : null
}

export function limitWords(
  { left, of, unit, resetsAt }: ProviderLimit,
  { t, locale }: ProviderWording
): string {
  const number = (value: number): string => new Intl.NumberFormat(locale).format(value)
  const amount = (value: number): string =>
    unit === 'usd' ? money(value, locale) : unit === 'percent' ? `${number(value)}%` : number(value)
  const what =
    of === null
      ? t('settings.providers.limit.left', '{{left}} left', { left: amount(left) })
      : t('settings.providers.limit.leftOf', '{{left}} of {{of}} left', {
          left: amount(left),
          of: amount(of)
        })
  const said =
    unit === 'requests-per-minute'
      ? t('settings.providers.limit.requests', '{{what}} requests this minute', { what })
      : unit === 'tokens-per-minute'
        ? t('settings.providers.limit.tokens', '{{what}} tokens this minute', { what })
        : what
  return resetsAt === null
    ? said
    : t('settings.providers.limit.until', '{{said}} until {{date}}', {
        said,
        date: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(resetsAt)
      })
}

type Limits = ProviderAccountState['limits']

/** The limits belong to the account, so the computer that asked last speaks for all. */
function newestLimitWords(
  each: readonly Limits[],
  name: string,
  wording: ProviderWording
): string | null {
  const read = each.reduce<Limits>(
    (best, limits) => (limits && (!best || limits.at > best.at) ? limits : best),
    null
  )
  return read && read.limits.length > 0
    ? wording.t('settings.providers.limit.read', '{{limits}}. Read from {{name}} {{time}}', {
        limits: read.limits.map((limit) => limitWords(limit, wording)).join(' · '),
        name,
        time: ago(read.at, wording)
      })
    : null
}

export const accountLimitWords = (
  { computers }: ProviderAccountView,
  name: string,
  wording: ProviderWording
): string | null =>
  newestLimitWords(
    computers.map(({ account }) => account?.limits ?? null),
    name,
    wording
  )

/** What a folded account says: something wrong before how many computers have it. */
export function accountSummary(
  account: ProviderAccountView,
  provider: InferenceProvider,
  wording: ProviderWording
): { text: string; bad: boolean } {
  const { t } = wording
  const different = account.computers.find(
    (computer) =>
      needsPerson(computer) ||
      (computer.account?.test?.kind === 'answered' && computer.account.test.proof === 'different')
  )
  const wrong =
    different ??
    account.computers.find(
      ({ state, account: known }) =>
        state === 'unreadable' ||
        (state === 'saved' &&
          (known?.health?.answer === 'key-refused' || known?.health?.answer === 'no-credit'))
    )
  if (wrong) {
    return {
      text: t('settings.providers.account.wrong', '{{computer}}: {{what}}', {
        computer: wrong.name,
        what:
          (wrong === different ? foundWords(wrong, provider, wording)?.text : null) ??
          computerWords(wrong, provider.name, wording)
      }),
      bad: true
    }
  }
  return {
    text: t('settings.providers.account.on', 'On {{count}} of {{all}} computers', {
      count: account.computers.filter(({ state }) => state === 'saved').length,
      all: account.computers.length
    }),
    bad: false
  }
}
