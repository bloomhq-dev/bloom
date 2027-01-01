export type BrowserLinkOpenAs = 'window' | 'split' | 'tab'

export type BrowserLinkOpeningSettings = {
  /** Links from Orca surfaces join the browser without taking focus from the pane they came from. */
  openLinksInAppInBackground?: boolean
  /** Split opens a link's browser tab beside its pane, tab in its group, window over the whole app;
   *  optional for profiles saved before it existed. */
  openLinksInAppPlacement?: BrowserLinkOpenAs
  /** Absent: the menu asks until a place is chosen. False: a click uses the last place. True: it always asks. */
  askWhereLinksOpen?: boolean
}

/** Explicit group targets stay strict; this only replaces automatic split-beside placement.
 *  A page in the window keeps its tab in the group its link came from. */
export function opensLinksAsTab(
  settings: Pick<BrowserLinkOpeningSettings, 'openLinksInAppPlacement'> | null | undefined
): boolean {
  const placement = settings?.openLinksInAppPlacement
  return placement === 'tab' || placement === 'window'
}
