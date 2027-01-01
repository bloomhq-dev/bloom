/** The panels under the lists of a column. In a low window they fold in this order. */
export const HEIGHT_PANELS = ['player', 'artifacts', 'terminal', 'browser'] as const
export type HeightPanel = (typeof HEIGHT_PANELS)[number]

export type SharingPanel = {
  id: HeightPanel
  folded: boolean
  /** What stays of it while folded. */
  header: number
  auto: number
  /** As the person left it; null is automatic. */
  kept: number | null
  /** Lower than this it folds. */
  least: number
  /** Always as high as what is in it. */
  fixed: boolean
  /** Folds before it makes another panel lower. */
  yields: boolean
}

export type PanelShares = {
  heights: Partial<Record<HeightPanel, number>>
  /** Open, but without room: shown folded until there is. */
  squeezed: readonly HeightPanel[]
}

const wantedHeight = ({ auto, kept, least, fixed }: SharingPanel): number =>
  fixed || kept === null ? auto : Math.max(least, kept)

/** `room` is the column without the gaps, `listsLeast` what the lists above the panels keep. */
export function sharePanelHeights(
  room: number,
  listsLeast: number,
  panels: readonly SharingPanel[]
): PanelShares {
  const squeezed: HeightPanel[] = []
  for (;;) {
    const open = panels
      .filter((panel) => !panel.folded && !squeezed.includes(panel.id))
      .map((panel) => {
        const wanted = wantedHeight(panel)
        return {
          ...panel,
          height: wanted,
          least: panel.fixed ? wanted : Math.min(panel.least, wanted)
        }
      })
    const headers = panels.reduce(
      (sum, panel) => (open.some(({ id }) => id === panel.id) ? sum : sum + panel.header),
      0
    )
    let over = open.reduce((sum, { height }) => sum + height, headers) - (room - listsLeast)
    let without: HeightPanel | undefined
    for (const panel of open) {
      if (over > 0 && panel.yields) {
        const given = Math.min(over, panel.height - panel.least)
        panel.height -= given
        over -= given
        without = over > 0 ? panel.id : undefined
      }
    }
    if (over > 0 && !without) {
      const spare = open.reduce((sum, { height, least }) => sum + height - least, 0)
      if (over <= spare) {
        for (const panel of open) {
          panel.height -= Math.ceil((over * (panel.height - panel.least)) / spare)
        }
      } else {
        without = HEIGHT_PANELS.find((id) => open.some((panel) => panel.id === id))
      }
    }
    if (!without) {
      return {
        heights: Object.fromEntries(open.map(({ id, height }) => [id, Math.floor(height)])),
        squeezed
      }
    }
    squeezed.push(without)
  }
}

export type StackedPanel = {
  height: number
  least: number
  header: number
  /** Folded and fixed panels keep their height. */
  sizes: boolean
  /** The lists at the top never fold. */
  folds: boolean
}

/** The panels that a divider resizes: the nearest above it, and the nearest below. */
export function besideDivider(
  stack: readonly StackedPanel[],
  divider: number
): { above: number; below: number } | null {
  const above = stack.slice(0, divider).findLastIndex(({ sizes }) => sizes)
  const below = stack.findIndex(({ sizes }, index) => index >= divider && sizes)
  return above === -1 || below === -1 ? null : { above, below }
}

/** Moves the divider above panel `divider` up, or down when `up` is negative. What gets too low stays at its least
 *  height until the pointer is halfway its header; then it folds, and the next one gives room. */
export function moveDivider(
  stack: readonly StackedPanel[],
  divider: number,
  up: number
): { heights: number[]; folded: number[] } {
  const heights = stack.map(({ height }) => height)
  const folded: number[] = []
  const beside = besideDivider(stack, divider)
  if (!beside || up === 0) {
    return { heights, folded }
  }
  const [grows, step] = up > 0 ? [beside.below, -1] : [beside.above, 1]
  let needed = Math.abs(up)
  for (let at = up > 0 ? divider - 1 : divider; needed > 0 && stack[at]; at += step) {
    const { height, least, header, sizes, folds } = stack[at]!
    if (!sizes) {
      continue
    }
    const spare = Math.max(0, height - least)
    let given = Math.min(needed, spare)
    if (needed > spare && folds) {
      if (needed - spare < (height - spare - header) / 2) {
        needed = 0
      } else {
        folded.push(at)
        given = height - header
      }
    }
    heights[at]! -= given
    heights[grows]! += given
    needed -= given
  }
  return { heights, folded }
}
