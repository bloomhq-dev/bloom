// When the Browser card in the right sidebar opens, folds and goes, and which page it shows.

export type CardPage = {
  tabId: string
  /** An agent opened it, so it is laid out wide and scaled. */
  byAgent: boolean
  /** The person opened, clicked, scrolled, typed or took over: then the card never folds by itself. */
  usedByPerson: boolean
  /** The person folded the card over it: then an agent never opens it again. */
  foldedByHand: boolean
}

/** The card of one workspace; without pages there is none. */
export type BrowserCard = {
  pages: readonly CardPage[]
  shownId: string
  folded: boolean
}

type IsBusy = (tabId: string) => boolean

const shownPage = (card: BrowserCard): CardPage | undefined =>
  card.pages.find(({ tabId }) => tabId === card.shownId)

const withPage = (
  card: BrowserCard | null,
  tabId: string,
  change: Partial<CardPage>
): readonly CardPage[] => {
  const pages = card?.pages ?? []
  const known = pages.find((page) => page.tabId === tabId)
  const next = {
    tabId,
    byAgent: false,
    usedByPerson: false,
    foldedByHand: false,
    ...known,
    ...change
  }
  return known ? pages.map((page) => (page === known ? next : page)) : [...pages, next]
}

export function openedByPerson(card: BrowserCard | null, tabId: string): BrowserCard {
  return {
    pages: withPage(card, tabId, { usedByPerson: true, foldedByHand: false }),
    shownId: tabId,
    folded: false
  }
}

/** What the person looks at stays; otherwise the new page shows. */
export function openedByAgent(card: BrowserCard | null, tabId: string): BrowserCard {
  const known = card?.pages.some((page) => page.tabId === tabId) === true
  const pages = withPage(card, tabId, known ? {} : { byAgent: true })
  return card && !card.folded && shownPage(card)?.usedByPerson
    ? { ...card, pages }
    : { pages, shownId: tabId, folded: false }
}

/** A link in a page of the card opened another: it counts as opened by whoever uses that page. */
export function openedByPage(
  card: BrowserCard | null,
  sourceId: string,
  tabId: string,
  shows: boolean
): BrowserCard {
  const source = card?.pages.find((page) => page.tabId === sourceId)
  const pages = withPage(card, tabId, {
    byAgent: source?.byAgent === true,
    usedByPerson: source?.usedByPerson !== false
  })
  return card && (!shows || card.folded || card.shownId !== sourceId)
    ? { ...card, pages }
    : { pages, shownId: tabId, folded: false }
}

/** An agent works on a page that is in the card already. */
export function usedByAgent(card: BrowserCard, tabId: string, isBusy: IsBusy): BrowserCard {
  const page = card.pages.find((each) => each.tabId === tabId)
  if (!page || page.foldedByHand || (card.shownId === tabId && !card.folded)) {
    return card
  }
  const shown = shownPage(card)
  const keeps = !card.folded && shown && (shown.usedByPerson || isBusy(shown.tabId))
  return keeps ? card : { ...card, shownId: tabId, folded: false }
}

export function usedByPerson(card: BrowserCard, tabId: string): BrowserCard {
  return card.pages.some((page) => page.tabId === tabId && !page.usedByPerson)
    ? { ...card, pages: withPage(card, tabId, { usedByPerson: true }) }
    : card
}

export function foldedByPerson(card: BrowserCard): BrowserCard {
  return {
    ...card,
    pages: card.pages.map((page) => ({ ...page, foldedByHand: true })),
    folded: true
  }
}

/** By its head, its list or the label above the message box. */
export const shownByPerson = openedByPerson

/** The agent closed the page, or its turn ended and it left the page alone for a while. */
export function agentDone(card: BrowserCard, tabId: string, isBusy: IsBusy): BrowserCard {
  if (card.folded || card.shownId !== tabId || shownPage(card)?.usedByPerson) {
    return card
  }
  const busy = card.pages.findLast((page) => page.tabId !== tabId && isBusy(page.tabId))
  return busy ? { ...card, shownId: busy.tabId } : { ...card, folded: true }
}

/** Its window was closed: it joins the list, and is the first to show when a folded card opens. */
export function keptInCard(card: BrowserCard | null, tabId: string): BrowserCard {
  const pages = withPage(card, tabId, { usedByPerson: true })
  return card && !card.folded ? { ...card, pages } : { pages, shownId: tabId, folded: true }
}

/** Closed, popped out or moved to a tab. */
export function leftCard(card: BrowserCard, tabId: string, isBusy: IsBusy): BrowserCard | null {
  const pages = card.pages.filter((page) => page.tabId !== tabId)
  if (pages.length === card.pages.length) {
    return card
  }
  if (pages.length === 0) {
    return null
  }
  if (card.shownId !== tabId) {
    return { ...card, pages }
  }
  const busy = pages.findLast((page) => isBusy(page.tabId) && !page.foldedByHand)
  const own = pages.findLast((page) => page.usedByPerson && !page.foldedByHand)
  const next = busy ?? own
  return { pages, shownId: (next ?? pages.at(-1)!).tabId, folded: card.folded || !next }
}
