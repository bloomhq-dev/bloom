import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { PATH_OR_HEADER } from '../../src/shared/bloom/orca-stays'
import { whyOrcaStays, withBloomName } from '../../src/shared/bloom/bloom-name'

type Catalog = { [key: string]: string | Catalog }

const LOCALES_DIR = resolve('src/renderer/src/i18n/locales')
const PHONE_LOCALES_DIR = resolve('mobile/src/i18n/locales')
const CATALOG = /[\\/]src[\\/]i18n[\\/](?:locales[\\/])?([A-Za-z-]+)\.json$/

/** One file with every language in it, by locale. */
export const LANGUAGE_TABLE = /[\\/]lark[\\/]lark-card-word-table\.json$/

/** The locale a catalog is for. */
export function catalogLocale(id: string): string | null {
  return CATALOG.exec(id.replace(/\?.*$/, ''))?.[1] ?? null
}

/** What names something of Orca itself, for the few texts that hold both; see bloom-name.ts for the English. */
const ACCOUNT_OR_SERVER: Record<string, string> = {
  de: 'Konto|Konten|Cloud|Relay|Server|Host|Client|Anmeldung|Mobile',
  es: '',
  fr: '',
  ja: 'アカウント|クラウド|リレー|サーバー|ホスト|クライアント|サインイン',
  ko: '계정|클라우드|릴레이|서버|호스트|클라이언트|로그인',
  pt: '',
  ru: '',
  tr: 'hesab|bulut|sunucu|ana makine|istemci|oturum',
  zh: '账号|账户|帐户|云|中继|服务器|主机|客户端|登录',
  'zh-Hant': '帳號|帳戶|雲端|中繼|伺服器|主機|用戶端|登入'
}
export const knowsLanguage = (locale: string): boolean =>
  locale.startsWith('en') || locale in ACCOUNT_OR_SERVER

const BEFORE =
  'cuentas?|servidor(?:es)?|cliente?s?|hosts?|comptes?|serveurs?|clients?|hôtes?|contas?|Remotos?|remotos?|учётн\\S* запис\\S*|аккаунт\\S*|сервер\\S*|клиент\\S*|хост\\S*'

function keptInTranslation(locale: string, text: string): Set<number> {
  const after = ACCOUNT_OR_SERVER[locale]
  const patterns = [
    ...(after ? [`Orca(?=['’]?\\p{L}{0,4}[ -]?(?:${after}))`] : []),
    `(?<=(?:${BEFORE}) (?:(?:de|d['’]|do|da) ?)?)Orca`,
    'Orca(?= (?:Cloud|Relay|Mobile|Server))'
  ]
  return new Set(
    [...text.matchAll(new RegExp(patterns.join('|'), 'giu'))].map((each) => each.index)
  )
}

/** Bloom ends in a consonant and Orca in a vowel, which some languages show in the words around a name. */
const GRAMMAR: Record<string, readonly (readonly [RegExp, string])[]> = {
  de: [[/⟦Bloom⟧s(?!\p{L})/gu, 'Blooms']],
  fr: [
    [/\b([Dd])['’]⟦Bloom⟧/g, '$1e Bloom'],
    [/\b([Qq]u|[Ll]orsqu|[Jj]usqu|[Pp]uisqu)['’]⟦Bloom⟧/g, '$1e Bloom'],
    [/\b[Ll]['’]⟦Bloom⟧/g, 'Bloom']
  ],
  ko: [
    [/⟦Bloom⟧가(?!\p{L})/gu, 'Bloom이'],
    [/⟦Bloom⟧는(?!\p{L})/gu, 'Bloom은'],
    [/⟦Bloom⟧를(?!\p{L})/gu, 'Bloom을'],
    [/⟦Bloom⟧와(?!\p{L})/gu, 'Bloom과'],
    [/⟦Bloom⟧로(?!\p{L})/gu, 'Bloom으로']
  ],
  tr: [
    [/⟦Bloom⟧(['’])n[ıi]n(?!\p{L})/gu, 'Bloom$1un'],
    [/⟦Bloom⟧(['’])y[ıi](?!\p{L})/gu, 'Bloom$1u'],
    [/⟦Bloom⟧(['’])y([ae])(?!\p{L})/gu, 'Bloom$1a'],
    [/⟦Bloom⟧(['’])yla(?!\p{L})/gu, 'Bloom$1la']
  ]
}

const COUNT = /\bOrca\b/g
const count = (text: string): number => text.match(COUNT)?.length ?? 0
const sentences = (text: string): string[] =>
  text.split(/(?<=[.!?…](?:["'”’»)])*)\s+|(?<=[。！？])/)
const places = (text: string): number[] => [...text.matchAll(/Orca/g)].map(({ index }) => index)

/** Where a translation keeps Orca: as in the English, sentence by sentence, then name by name. */
function keptPlaces(locale: string, english: string, text: string, onPhone: boolean): Set<number> {
  const all = places(text)
  const kept = whyOrcaStays(english, onPhone)
  if (kept.size === 0 || all.length === 0) {
    return new Set()
  }
  if (kept.size === count(english)) {
    return new Set(all)
  }
  const [theirs, ours] = [sentences(english), sentences(text)]
  if (theirs.length === ours.length && theirs.length > 1) {
    let at = 0
    return new Set(
      ours.flatMap((sentence, i) => {
        const start = text.indexOf(sentence, at)
        at = start + sentence.length
        return [...keptPlaces(locale, theirs[i], sentence, onPhone)].map((place) => start + place)
      })
    )
  }
  const named = keptInTranslation(locale, text)
  if (named.size !== kept.size && all.length === count(english)) {
    const order = [...english.matchAll(COUNT)].map(({ index }) => kept.has(index))
    return new Set(all.filter((_, i) => order[i]))
  }
  return named
}

// A path or a header is the same in every language; it steps aside while the words around it change.
const ASIDE = '\u0001rca'
const setAside = (text: string): string =>
  PATH_OR_HEADER.where.reduce((rest, pattern) => rest.replace(pattern, ASIDE), text)

/** One translated text. The English of the same key says what Orca means in it. */
export function translatedBloomName(
  locale: string,
  english: string | undefined,
  text: string,
  onPhone = false
): string {
  if (locale.startsWith('en')) {
    return withBloomName(text, onPhone)
  }
  if (!/orca/i.test(text)) {
    return text
  }
  const source = setAside(english ?? '')
  const words = setAside(text)
  const kept =
    count(source) > 0
      ? keptPlaces(locale, source, words, onPhone)
      : keptInTranslation(locale, words)
  let result = words.replace(/Orca/g, (name, at: number) => (kept.has(at) ? name : '⟦Bloom⟧'))
  // The name in capitals is a title, or a slip in a translation.
  result = result.replace(/(?<![\w-])ORCA(?![\w-])/g, text === 'ORCA' ? 'BLOOM' : '⟦Bloom⟧')
  for (const [pattern, words] of GRAMMAR[locale] ?? []) {
    result = result.replace(pattern, words)
  }
  return result.replaceAll('⟦Bloom⟧', 'Bloom').replaceAll(ASIDE, 'Orca')
}

function rewrite(locale: string, english: Catalog, catalog: Catalog, onPhone: boolean): Catalog {
  return Object.fromEntries(
    Object.entries(catalog).map(([key, value]) => {
      const source = english[key] ?? english[key.replace(/_(?:zero|two|few|many)$/, '_other')]
      return typeof value === 'string'
        ? [
            key,
            translatedBloomName(
              locale,
              typeof source === 'string' ? source : undefined,
              value,
              onPhone
            )
          ]
        : [key, rewrite(locale, typeof source === 'object' ? source : {}, value, onPhone)]
    })
  )
}

/** A whole catalog, as it goes into the app. */
export function withBloomNames(locale: string, catalog: Catalog, onPhone = false): Catalog {
  const folder = onPhone ? PHONE_LOCALES_DIR : LOCALES_DIR
  const english: Catalog = JSON.parse(readFileSync(resolve(folder, 'en.json'), 'utf8'))
  return rewrite(locale, english, catalog, onPhone)
}

/** A table with every language in it, as it goes into the app. Lark writes them as en_us and zh_hk. */
export function withBloomNamesInTable(table: Record<string, Catalog>): Record<string, Catalog> {
  const ours = (locale: string): string => (locale === 'zh_hk' ? 'zh-Hant' : locale.slice(0, 2))
  return Object.fromEntries(
    Object.entries(table).map(([locale, words]) => [
      locale,
      rewrite(ours(locale), table.en_us, words, false)
    ])
  )
}

/** Gives the catalogs Bloom's name: as modules in the main process, as files for the window. */
export function createBloomNameCatalogsPlugin(): Plugin {
  return {
    name: 'bloom-name-catalogs',
    enforce: 'pre',
    transform(code, id) {
      if (LANGUAGE_TABLE.test(id.replace(/\?.*$/, '')) && code.trimStart().startsWith('{')) {
        return { code: JSON.stringify(withBloomNamesInTable(JSON.parse(code))), map: null }
      }
      const locale = catalogLocale(id)
      if (!locale || !code.trimStart().startsWith('{')) {
        return null
      }
      return { code: JSON.stringify(withBloomNames(locale, JSON.parse(code))), map: null }
    },
    generateBundle(_options, bundle) {
      for (const [fileName, output] of Object.entries(bundle)) {
        if (output.type !== 'asset' || !fileName.endsWith('.json')) {
          continue
        }
        const locale = output.originalFileNames
          .map((name) => catalogLocale(`/${name}`))
          .find(Boolean)
        if (locale) {
          const text = Buffer.from(output.source).toString('utf8')
          output.source = JSON.stringify(withBloomNames(locale, JSON.parse(text)))
        }
      }
    }
  }
}
