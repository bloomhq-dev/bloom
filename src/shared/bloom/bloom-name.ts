import {
  meansAnotherComputer,
  ORCA_HOST,
  ORCA_STAYS,
  ORCA_STAYS_ON_PHONE,
  PATH_OR_HEADER,
  THIS_APP_AFTER_ALL
} from './orca-stays'

/**
 * Bloom is a changed copy of Orca, and its texts come from Orca. Where they name this app, they say Bloom; where they
 * name something of Orca itself, they stay. orca-stays.ts is the list of those places.
 */

// With "an" before it, which becomes "a". Not in a path, a header or an address: X-Orca-Token, /Orca, Orca.app.
const THIS_APP =
  /(?<![/\\_.@#$]|(?<!\b[Nn]on)-)\b([Aa]n )?(?:Orca|ORCA|orca(?= CLI\b)|(?<=^['"]?)orca(?= (?:cli|first|emulator)['"]?$)|(?<=^['"]?restart )orca(?=['"]?$))\b(?![/\\_]|\.(?:app|exe|dmg|desktop)\b|(?:['’]s)? [\w ]+\.app\b(?! was not found))/g

export type NameEdit = { start: number; end: number; text: string }

/** In capitals in a title, and small among the words a search knows. */
const inCaseOf = (found: string): string =>
  found.endsWith('ORCA') ? 'BLOOM' : found.endsWith('orca') ? 'bloom' : 'Bloom'

/** Where an English text names this app, and what stands there in Bloom. */
export function bloomNameEdits(text: string, onPhone = false): NameEdit[] {
  if (!/orca/i.test(text)) {
    return []
  }
  const kept = whyOrcaStays(text, onPhone)
  return [...text.matchAll(THIS_APP)].flatMap(({ 0: found, 1: article, index }) =>
    kept.has(index + (article?.length ?? 0))
      ? []
      : [
          {
            start: index,
            end: index + found.length,
            text: `${article ? `${article[0]} ` : ''}${inCaseOf(found)}`
          }
        ]
  )
}

/** An English text with Bloom's name for this app; in a template, before its values are filled in. */
export function withBloomName(text: string, onPhone = false): string {
  let result = ''
  let at = 0
  for (const edit of bloomNameEdits(text, onPhone)) {
    result += text.slice(at, edit.start) + edit.text
    at = edit.end
  }
  return result + text.slice(at)
}

/** Where an English text keeps the name Orca, and why. */
export function whyOrcaStays(text: string, onPhone = false): Map<number, string> {
  const found = new Map<number, string>()
  const lists = [
    PATH_OR_HEADER,
    ...ORCA_STAYS,
    ...(meansAnotherComputer(text) ? [ORCA_HOST] : []),
    ...(onPhone ? ORCA_STAYS_ON_PHONE : [])
  ]
  for (const { why, where } of lists) {
    for (const { 0: match, index } of where.flatMap((pattern) => [...text.matchAll(pattern)])) {
      const at = index + match.toLowerCase().indexOf('orca')
      found.set(at, found.get(at) ?? why)
    }
  }
  for (const { index } of THIS_APP_AFTER_ALL.flatMap((each) => [...text.matchAll(each)])) {
    found.delete(index)
  }
  return found
}
