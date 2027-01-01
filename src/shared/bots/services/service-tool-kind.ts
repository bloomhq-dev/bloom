// What a service's tool does. Its own label is never enough: it only looks things up when its label,
// its name and the owner's trust in the service all say so. What is unknown counts as a change.
import type { ServiceToolKind } from './bot-services'

const words = (list: string): ReadonlySet<string> => new Set(list.split(' '))

const LOOKS = words(
  'get list search read fetch find query lookup look view show describe count resolve retrieve check whoami browse explain filter inspect preview status'
)
const DELETES = words(
  'delete deletes deleted remove removes removed destroy destroys drop drops purge purges erase erases wipe wipes trash trashes trashed truncate clear clears reset resets revoke revokes uninstall terminate discard prune rm del unpublish forget kill'
)
/** End something too, but are also nouns, so not behind a word that looks: `list_archive`. */
const ENDS = words(
  'archive archives archived close closes void voids unsubscribe cleanup empty flush deactivate expunge retire'
)
/** Names without a break: `deletepage`, `page_deletion`, `wipeout`. */
const DELETES_INSIDE =
  /^(?:delet|destroy|remov|purg|eras|wipe|trash|truncat|uninstall|unpublish|expung|revok|archiv)|(?:delete|deletion|destroy|remove|removal|purge|erase|wipe|archive)s?$/
/** Runs what it is told, so what it does can't be known from outside. */
const ANYTHING = words(
  'execute exec eval script scripts shell bash sql graphql javascript python terminal command raw'
)
const ANYTHING_FIRST = words('run call invoke request api http')
/** Verbs that are no nouns, so they count anywhere in a name: `get_or_create_page`. */
const CHANGES = words(
  'create add update edit write send insert upsert publish modify append assign cancel submit approve merge deploy enable disable rename upload import invite transfer pay refund charge restore replace'
)
/** Arguments that say what a tool with many uses does. */
const SAYS_WHAT = words('action actions operation operations op method verb command cmd mode type')

/** Keys that delete when they are on: `in_trash`, `isDeleted`. Behind `include` they only filter. */
const ENDED = words('deleted archived archive trashed trash removed')
const FILTERS = words('include includes included show with list only exclude without find filter')

/** `notion-createPages` → notion, create, pages. */
export function toolNameWords(name: string): string[] {
  return name
    .normalize('NFKC')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

/** Also in capitals or mixed: `dELETE`, `DELETEpage`. */
function saysDelete(text: string): boolean {
  const all = [...toolNameWords(text), ...toolNameWords(text.toLowerCase())]
  return (
    all.some((word) => DELETES.has(word)) ||
    (!LOOKS.has(all[0] ?? '') && all.some((word) => ENDS.has(word) || DELETES_INSIDE.test(word)))
  )
}

export type ServiceTool = {
  name: string
  title?: string
  description?: string
  annotations?: { readOnlyHint?: unknown; destructiveHint?: unknown }
}

export function serviceToolKind(
  tool: ServiceTool,
  /** `known`: a service of Bloom's own catalog, whose label may be believed beside its name. */
  service: { known: boolean; words?: readonly string[] }
): ServiceToolKind {
  const all = toolNameWords(tool.name)
  // A service often puts its own name first: notion-search.
  const first = all.findIndex((word) => !service.words?.includes(word))
  const name = first === -1 ? all : all.slice(first)
  if (
    saysDelete(tool.name) ||
    saysDelete(name.join(' ')) ||
    (tool.title !== undefined && toolNameWords(tool.title).some((word) => DELETES.has(word))) ||
    tool.annotations?.destructiveHint === true
  ) {
    return 'delete'
  }
  if (name.some((word) => ANYTHING.has(word)) || ANYTHING_FIRST.has(name[0] ?? '')) {
    return 'any'
  }
  const looks =
    service.known &&
    tool.annotations?.readOnlyHint === true &&
    LOOKS.has(name[0] ?? '') &&
    !name.some((word) => CHANGES.has(word))
  return looks ? 'look' : 'change'
}

/** Deeper than any real call; what can't be looked through counts as the worst. */
const MAX_DEPTH = 40

/** A tool with many uses says in its arguments that this one deletes. `looks`: a tool that surely
 *  only looks filters by words like archived. */
export function argumentsDelete(value: unknown, looks = false, depth = 0): boolean {
  if (typeof value === 'string') {
    const written = parsedText(value)
    return written !== undefined && argumentsDelete(written, looks, depth + 1)
  }
  if (typeof value !== 'object' || value === null) {
    return false
  }
  return (
    depth > MAX_DEPTH ||
    Object.entries(value).some(
      ([key, inner]) =>
        (!Array.isArray(value) &&
          (keyDeletes(key, inner, looks) || actionDeletes(key, inner, looks))) ||
        argumentsDelete(inner, looks, depth + 1)
    )
  )
}

/** `{ delete: true }`, `{ remove: ['x'] }`, `{ in_trash: 'true' }`. */
function keyDeletes(key: string, value: unknown, looks: boolean): boolean {
  const isOff =
    value === undefined ||
    value === null ||
    value === false ||
    value === 0 ||
    value === '' ||
    (typeof value === 'string' && /^(?:false|no|off|0)$/i.test(value.trim())) ||
    (Array.isArray(value) && value.length === 0)
  if (isOff) {
    return false
  }
  const name = toolNameWords(key)
  return (
    DELETES.has(name[0] ?? '') ||
    DELETES.has(key.toLowerCase()) ||
    (!looks && ENDED.has(name.at(-1) ?? '') && !FILTERS.has(name[0] ?? ''))
  )
}

function actionDeletes(key: string, value: unknown, looks: boolean): boolean {
  const name = toolNameWords(key)
  const isAction = name.some((word) => SAYS_WHAT.has(word))
  const isState = !looks && name.some((word) => word === 'status' || word === 'state')
  return (Array.isArray(value) ? value : [value]).some(
    (each) =>
      typeof each === 'string' &&
      each.length < 200 &&
      ((isAction && saysDelete(each)) ||
        (isState && toolNameWords(each).some((word) => ENDED.has(word))))
  )
}

/** Arguments written as JSON inside a text. */
function parsedText(text: string): unknown {
  if (!/^\s*[[{"]/.test(text)) {
    return undefined
  }
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export type ServiceDecision = 'pass' | 'ask' | 'refuse'

/** What is known to delete always asks, whatever the level. */
export function serviceDecision(
  level: 'nothing' | 'read' | 'ask' | 'all',
  kind: ServiceToolKind
): ServiceDecision {
  if (level === 'nothing') {
    return 'refuse'
  }
  if (kind === 'look') {
    return 'pass'
  }
  return level === 'read' ? 'refuse' : level === 'all' && kind === 'change' ? 'pass' : 'ask'
}
