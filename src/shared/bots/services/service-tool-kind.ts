// What a service's tool does. Its own label is never enough: it only looks things up when its label,
// its name and the owner's trust in the service all say so. What is unknown counts as a change.
import type { ServiceToolKind } from './bot-services'

const words = (list: string): ReadonlySet<string> => new Set(list.split(' '))

const LOOKS = words(
  'get list search read fetch find query lookup look view show describe count resolve retrieve check whoami browse explain filter inspect preview status'
)
const DELETES = words(
  'delete deletes deleted remove removes destroy drop purge erase wipe trash truncate clear reset revoke uninstall terminate discard prune rm del unpublish forget kill'
)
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
  if (name.some((word) => DELETES.has(word)) || tool.annotations?.destructiveHint === true) {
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

/** A tool with many uses says in its arguments that this one deletes. */
export function argumentsDelete(value: unknown, depth = 0): boolean {
  if (depth > 6 || typeof value !== 'object' || value === null) {
    return false
  }
  return Object.entries(value).some(([key, inner]) => {
    if (typeof inner === 'string' && toolNameWords(key).some((word) => SAYS_WHAT.has(word))) {
      return toolNameWords(inner).some((word) => DELETES.has(word))
    }
    return argumentsDelete(inner, depth + 1)
  })
}

export type ServiceDecision = 'pass' | 'ask' | 'refuse'

/** Deleting always asks, whatever the level. */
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
