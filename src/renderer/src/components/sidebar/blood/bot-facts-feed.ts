import type { useBotSidebarList } from '@/components/bots/sidebar/use-bot-sidebar-list'
import { NO_FEED_BOTS, type FeedBotLine, type FeedBots } from './blood-feed'
import type { BotFactsBook, LineFacts, LinePlace } from './bot-facts'
import { NO_ROW } from './BotFacts'
import type { LineMark } from './bot-art'
import type { BotPainter, FaceRing } from './bot-painter'
import { spotKey, type BotSpots } from './bot-list-offset'

export type BloodBotRows = { feed: FeedBots; pictures: ReadonlyMap<number, CanvasImageSource> }
export const NO_BOT_ROWS: BloodBotRows = { feed: NO_FEED_BOTS, pictures: new Map() }

/** What stands in Blood's list; the heading over pinned rows is one of them. */
export type ShownBot =
  | ReturnType<typeof useBotSidebarList>['rows'][number]
  | { id: 'pins'; kind: 'pins' }

const NO_PLACES: readonly LinePlace[] = []
const FIRST_PICTURE = 1000
/** Clear of the numbers bots' own pictures have. */
const FIRST_LINE_PICTURE = 100_000
/** `pl-3` around a row in a folder, SidebarBotsSectionContent.tsx. */
const FOLDER_INDENT = 12
const ROW = 48
/** The lines of the bots behind a main row, after those of its own; of such a bot's line, its workers. */
export const behindListKey = (id: string): string => `${id} behind`
/** The filter button's own size, blood/sidebar/icons.blood. */
const FILTER_SIZE = 14
const FILTER_ON: readonly LineMark[] = [
  {
    kind: 'icon',
    icon: 'filter',
    x: 0,
    size: FILTER_SIZE,
    ink: 'var(--worktree-sidebar-accent-foreground)'
  }
]
const FILTER_PICTURE = 999
const PINS_HEADER = 28
/** `pb-1.5` under a bot's box, BotSidebarDragFrame.tsx. */
const UNDER_BOX = 6
/** Between the pinned rows and the rest, BotSidebarVirtualRows.tsx. */
const UNDER_PINS = 12
/** On both sides of the dot between two links. */
const DOT_GAP = 4
/** A line with a project's name keeps its marks beside its title. */
const ONE_LINE = 32

const middleOf = (height: number): number => (height > ONE_LINE ? 12 : Math.ceil(height / 2))

export function nameOfBotRow(entry: Exclude<ShownBot, { kind: 'pins' }>): string {
  return entry.kind === 'folder'
    ? entry.folder.name
    : entry.kind === 'bot'
      ? entry.bot.name
      : entry.group.name
}

export type BotRowsView = {
  shown: readonly ShownBot[]
  pinsName: string
  inFolder: (id: string) => boolean
  /** How many of the rows are pinned ones. */
  pinned: number
  faces: readonly { at: number; signal: string }[]
  open: boolean
  first: boolean
  find: FeedBots['find']
  /** The filter leaves finished workers out. */
  filtered: boolean
}

/** Blood's feed from what the data components said, with its pictures and where each row stands. */
export function feedOfFacts(
  book: BotFactsBook,
  painter: BotPainter,
  view: BotRowsView
): BloodBotRows & { lineKeys: string[]; spots: BotSpots } {
  const { shown, open, first, find, faces } = view
  const pictures = new Map<number, CanvasImageSource>()
  const lineKeys: string[] = []
  const spots: BotSpots = new Map()
  const signals = new Map(faces.map(({ at, signal }) => [at, signal]))
  const pinsShown = shown[0]?.kind === 'pins' ? 1 : 0
  let listed = 0

  const picture = (id: number, made: HTMLCanvasElement | null): number => {
    if (made) {
      pictures.set(id, made)
    }
    return made ? id : 0
  }
  const lineOf = (
    facts: LineFacts,
    place: LinePlace,
    {
      top,
      left,
      dimmed,
      from,
      indent
    }: { top: number; left: number; dimmed: boolean; from: number; indent: number }
  ): FeedBotLine => {
    const { marks, endMarks, signMarks, link, ...said } = facts
    const at = lineKeys.push(place.key) - 1
    const id = FIRST_LINE_PICTURE + 4 * at
    const middle = middleOf(facts.height)
    spots.set(spotKey('line', at), { top: listed + top, height: facts.height })
    const tree = place.tree && painter.tree(place.tree, top - from, facts.height, middle)
    return {
      ...said,
      at,
      tree: picture(id + 2, tree?.image ?? null),
      treeLeft: tree ? tree.left + indent : 0,
      treeWidth: tree?.width ?? 0,
      top,
      left,
      text: left + facts.text,
      titleWidth: link ? painter.wide(facts.title, facts.size) + 0.5 : 0,
      picture: picture(id, painter.marks(marks, facts.text, facts.height, middle)),
      end: picture(id + 1, painter.marks(endMarks, facts.endWidth, facts.height, middle)),
      sign: picture(id + 3, painter.marks(signMarks, facts.signWidth, facts.height, middle)),
      dimmed: facts.dimmed || dimmed
    }
  }
  const linesOf = (id: string, indent: number, from: number) => {
    const lists = [book.get('list', id), book.get('list', behindListKey(id))].filter(
      (list) => list !== undefined
    )
    const lines: FeedBotLine[] = []
    let y = from
    let end = from
    for (const { place, dimmed } of lists.flatMap(({ places, dimmed }) =>
      places
        .flatMap((place) => [
          place,
          ...(book.get('list', behindListKey(place.key))?.places ?? NO_PLACES)
        ])
        .map((place) => ({ place, dimmed }))
    )) {
      const facts = book.get('line', place.key)
      if (!facts) {
        continue
      }
      const before = place.beside ? lines.at(-1) : undefined
      const dot = before && 2 * DOT_GAP + painter.wide('·', facts.size)
      const top = before?.top ?? y + place.gap
      const left = before && dot ? before.text + before.titleWidth + dot : place.left + indent
      lines.push(lineOf(facts, place, { top, left, dimmed, from: end, indent }))
      end = top + facts.height
      y = top + facts.height + (place.below ?? 0)
    }
    return { lines, height: y - from + (lines.length > 0 ? (lists.at(-1)?.under ?? 0) : 0) }
  }

  const items = shown.map((entry, at): FeedBots['items'][number] => {
    const { badge, art, ...said } = book.get('row', entry.id) ?? NO_ROW
    const isPins = entry.kind === 'pins'
    const index = at - pinsShown
    const above = index > 0 && index === view.pinned ? UNDER_PINS : 0
    const indent = view.inFolder(entry.id) ? FOLDER_INDENT : 0
    const own = isPins ? PINS_HEADER : ROW
    const id = FIRST_PICTURE + 2 * at
    const signal = signals.get(at)
    if (open && art) {
      picture(
        id,
        painter.row(art, badge, (who) => book.get('face', who))
      )
    } else if (art?.kind === 'bot' && signal !== undefined) {
      const ring: FaceRing =
        signal === 'attention' || signal === 'working' ? signal : said.active ? 'current' : null
      picture(id + 1, painter.face(art, ring))
    }
    // Pinned's own button is lower than its row.
    if (!isPins) {
      spots.set(spotKey('bot', at), { top: listed + above, height: own })
    }
    const under = open ? linesOf(entry.id, indent, above + own) : { lines: [], height: 0 }
    const room = isPins || entry.kind === 'folder' ? 0 : UNDER_BOX
    const height = above + own + under.height + room
    listed += height
    return {
      ...said,
      kind: entry.kind === 'group' ? 'bot' : entry.kind,
      above,
      under: room,
      indent,
      name: isPins ? view.pinsName : nameOfBotRow(entry),
      picture: id,
      faceWorking: signal === 'working',
      height,
      lines: under.lines
    }
  })
  const filter = view.filtered
    ? picture(FILTER_PICTURE, painter.marks(FILTER_ON, FILTER_SIZE, FILTER_SIZE, FILTER_SIZE / 2))
    : 0
  return {
    feed: { shown: true, open, first, find, filter, items, faces: faces.map(({ at }) => ({ at })) },
    pictures,
    lineKeys,
    spots
  }
}
