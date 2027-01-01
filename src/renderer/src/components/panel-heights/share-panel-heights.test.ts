import { describe, expect, it } from 'vitest'
import {
  moveDivider,
  sharePanelHeights,
  type SharingPanel,
  type StackedPanel
} from './share-panel-heights'

const panel = (id: SharingPanel['id'], more: Partial<SharingPanel> = {}): SharingPanel => ({
  id,
  folded: false,
  header: 38,
  auto: 200,
  kept: null,
  least: 160,
  fixed: false,
  yields: false,
  ...more
})

describe('sharePanelHeights', () => {
  it('gives every panel its own height while there is room', () => {
    expect(
      sharePanelHeights(900, 160, [panel('artifacts', { kept: 300 }), panel('terminal')])
    ).toEqual({ heights: { artifacts: 300, terminal: 200 }, squeezed: [] })
  })

  it('takes from each by what it has above its least height', () => {
    // 160 + 360 + 260 = 780 in 630: 150 too much, over 200 and 100 to spare.
    expect(
      sharePanelHeights(630, 160, [
        panel('artifacts', { kept: 360 }),
        panel('terminal', { kept: 260 })
      ])
    ).toEqual({ heights: { artifacts: 260, terminal: 210 }, squeezed: [] })
  })

  it('folds one panel when the least heights do not fit, and gives its room back', () => {
    expect(
      sharePanelHeights(470, 160, [
        panel('artifacts', { kept: 360 }),
        panel('terminal', { kept: 260 })
      ])
    ).toEqual({ heights: { terminal: 260 }, squeezed: ['artifacts'] })
  })

  it('folds all of them in a very low column', () => {
    expect(sharePanelHeights(200, 160, [panel('artifacts'), panel('terminal')]).squeezed).toEqual([
      'artifacts',
      'terminal'
    ])
  })

  it('folds a panel that yields before another gets lower', () => {
    const player = panel('player', { auto: 400, least: 276, yields: true })
    const terminal = panel('terminal', { kept: 300 })
    expect(sharePanelHeights(700, 160, [player, terminal])).toEqual({
      heights: { terminal: 300 },
      squeezed: ['player']
    })
    expect(sharePanelHeights(760, 160, [player, terminal]).heights).toEqual({
      player: 300,
      terminal: 300
    })
    expect(sharePanelHeights(700, 160, [{ ...player, yields: false }, terminal]).squeezed).toEqual(
      []
    )
  })

  it('leaves a low automatic height as it is', () => {
    expect(sharePanelHeights(900, 160, [panel('artifacts', { auto: 120 })]).heights).toEqual({
      artifacts: 120
    })
  })
})

describe('moveDivider', () => {
  const at = (height: number, more: Partial<StackedPanel> = {}): StackedPanel => ({
    height,
    least: 160,
    header: 38,
    sizes: true,
    folds: true,
    ...more
  })
  const lists = at(300, { folds: false })

  it('moves room between the two panels beside it', () => {
    expect(moveDivider([lists, at(250), at(200)], 2, 50).heights).toEqual([300, 200, 250])
    expect(moveDivider([lists, at(250), at(200)], 2, -30).heights).toEqual([300, 280, 170])
  })

  it('holds at the least height, then folds and goes on with the next', () => {
    expect(moveDivider([lists, at(250), at(200)], 2, 140)).toEqual({
      heights: [300, 160, 290],
      folded: []
    })
    expect(moveDivider([lists, at(250), at(200)], 2, 160)).toEqual({
      heights: [300, 38, 412],
      folded: [1]
    })
    expect(moveDivider([lists, at(250), at(200)], 2, 232)).toEqual({
      heights: [280, 38, 432],
      folded: [1]
    })
  })

  it('never folds the lists', () => {
    expect(moveDivider([lists, at(200)], 1, 900)).toEqual({ heights: [160, 340], folded: [] })
  })

  it('passes over folded and fixed panels, and does nothing without one on each side', () => {
    const still = at(38, { sizes: false })
    expect(moveDivider([lists, still, at(200)], 1, 40).heights).toEqual([260, 38, 240])
    expect(moveDivider([lists, still], 1, 40).heights).toEqual([300, 38])
  })
})
