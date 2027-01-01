import { createListenerSet } from '#shared/collections/listener-set'
import { acquireWebviewsDragPassthrough } from '@/lib/browser/guest/webview-drag-passthrough'
import { holdPtyResizesForPanelDrag } from '@/lib/pane-manager/pane-layout/pty-resize-hold-for-drag'
import { keepPanelHeights, keptPanelHeight, subscribePanelHeights } from './panel-height-store'
import {
  besideDivider,
  moveDivider,
  sharePanelHeights,
  type HeightPanel,
  type SharingPanel,
  type StackedPanel
} from './share-panel-heights'

/** What the lists above the panels keep. */
const LISTS_LEAST = { left: 320, right: 160 }
// As long as the slide of a folding panel in looks/panels.css.
const SLIDE_MS = 260

export type PanelSpec = {
  id: HeightPanel
  folded: boolean
  least: number
  fixed?: boolean
  yields?: boolean
  auto: (column: { width: number; height: number }) => number
  /** What its automatic height depends on, beside the column. */
  watch?: () => Element | null
  /** Changes when something else is in it. */
  shows?: string
  fold: () => void
}

/** Why an open panel shows folded: too low in the drag that goes on, or no room in the column. */
type Shut = 'dragged' | 'squeezed' | null
export type PanelState = {
  shut: Shut
  /** Squeezed, and the other panels can make room for it. */
  canOpen: boolean
}
const OPEN: PanelState = { shut: null, canOpen: false }

type Member = {
  element: HTMLElement
  spec: PanelSpec
  state: PanelState
  height: number
  slide?: number
  watched?: Element | null
}
type Drag = {
  divider: number
  stack: StackedPanel[]
  members: Member[]
  moved: boolean
  folded: readonly Member[]
}

/** One column: shares its height over the panels in it and moves the dividers between them. */
class PanelColumn {
  private members: Member[] = []
  private readonly handles = new Map<HeightPanel, HTMLElement>()
  /** Opened by the person where there was no room: these no longer yield. */
  private readonly insists = new Set<HeightPanel>()
  private readonly listeners = createListenerSet()
  private readonly sizes = new ResizeObserver(() => this.sized())
  private readonly stopListening = subscribePanelHeights(() => this.layout())
  private drag: Drag | null = null
  private height = 0

  constructor(private readonly element: HTMLElement) {
    this.sizes.observe(element)
  }

  readonly subscribe = this.listeners.subscribe
  state = (id: HeightPanel): PanelState => this.find(id)?.state ?? OPEN

  private find = (id: HeightPanel): Member | undefined =>
    this.members.find(({ spec }) => spec.id === id)

  join(element: HTMLElement, spec: PanelSpec): void {
    this.members = [...this.members, { element, spec, state: OPEN, height: 0 }].sort((a, b) =>
      a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
    )
    this.layout()
  }

  update(spec: PanelSpec): void {
    const member = this.find(spec.id)
    if (!member) {
      return
    }
    if (member.spec.folded !== spec.folded) {
      this.slide(member)
      if (spec.folded) {
        this.insists.delete(spec.id)
      }
    }
    member.spec = spec
    this.layout()
  }

  /** True when it was the last one. */
  leave(id: HeightPanel): boolean {
    const member = this.find(id)
    window.clearTimeout(member?.slide)
    if (member?.watched) {
      this.sizes.unobserve(member.watched)
    }
    this.members = this.members.filter((each) => each !== member)
    this.drag = null
    if (this.members.length > 0) {
      this.layout()
      return false
    }
    this.sizes.disconnect()
    this.stopListening()
    return true
  }

  setHandle(id: HeightPanel, handle: HTMLElement | null): void {
    if (handle) {
      this.handles.set(id, handle)
      this.describe()
    } else {
      this.handles.delete(id)
    }
  }

  private slide(member: Member): void {
    window.clearTimeout(member.slide)
    member.element.setAttribute('data-panel-slides', '')
    member.slide = window.setTimeout(
      () => member.element.removeAttribute('data-panel-slides'),
      SLIDE_MS + 40
    )
  }

  private sized(): void {
    if (this.drag && this.element.clientHeight !== this.height) {
      this.endDrag()
    }
    this.layout()
  }

  private room(): number {
    const gap = Number.parseFloat(getComputedStyle(this.element).rowGap) || 0
    return this.element.clientHeight - gap * this.members.length
  }

  private listsLeast(): number {
    return this.element.hasAttribute('data-app-left-column') ? LISTS_LEAST.left : LISTS_LEAST.right
  }

  private header = ({ element }: Member): number =>
    (element.querySelector<HTMLElement>('h2')?.offsetHeight ?? 36) + 2

  private sharing(): SharingPanel[] {
    const column = { width: this.element.clientWidth, height: this.element.clientHeight }
    return this.members.map((member) => {
      const { id, folded, least, auto, fixed = false, yields = false } = member.spec
      const kept = keptPanelHeight(id)
      member.element.toggleAttribute('data-panel-sized', kept !== null && !fixed)
      return {
        id,
        folded,
        header: this.header(member),
        // Folded, what is in it may not be drawn, and it takes no height.
        auto: folded ? 0 : auto(column),
        kept,
        least,
        fixed,
        yields: yields && kept === null && !this.insists.has(id)
      }
    })
  }

  private layout(): void {
    for (const member of this.members) {
      const watched = member.spec.watch?.() ?? null
      if (watched !== member.watched) {
        if (member.watched) {
          this.sizes.unobserve(member.watched)
        }
        if (watched) {
          this.sizes.observe(watched)
        }
        member.watched = watched
      }
    }
    if (this.drag) {
      return
    }
    this.height = this.element.clientHeight
    if (this.height === 0) {
      return
    }
    const room = this.room()
    const listsLeast = this.listsLeast()
    const sharing = this.sharing()
    const { heights, squeezed } = sharePanelHeights(room, listsLeast, sharing)
    let changed = false
    for (const member of this.members) {
      const { id, folded } = member.spec
      const shut = squeezed.includes(id) ? 'squeezed' : null
      const canOpen =
        shut !== null &&
        !sharePanelHeights(
          room,
          listsLeast,
          sharing.map((each) => (each.id === id ? { ...each, yields: false } : each))
        ).squeezed.includes(id)
      const height = heights[id]
      member.height = height ?? this.header(member)
      // While it is shut its open height stays, for what slides or waits in it.
      if (height !== undefined) {
        member.element.style.setProperty('--panel-height', `${height}px`)
      } else if (folded && !member.element.style.getPropertyValue('--panel-height')) {
        member.element.style.setProperty('--panel-height', `${keptPanelHeight(id) ?? 240}px`)
      }
      changed = this.setState(member, { shut, canOpen }) || changed
    }
    this.describe()
    if (changed) {
      this.listeners.notify()
    }
  }

  private setState(member: Member, { shut, canOpen }: PanelState): boolean {
    if (member.state.shut === shut && member.state.canOpen === canOpen) {
      return false
    }
    member.state = { shut, canOpen }
    return true
  }

  private stack(): StackedPanel[] {
    const panels = this.members.reduce((sum, { height }) => sum + height, 0)
    const lists = this.room() - panels
    return [
      {
        height: lists,
        least: Math.min(lists, this.listsLeast()),
        header: 0,
        sizes: true,
        folds: false
      },
      ...this.members.map((member) => ({
        height: member.height,
        least: Math.min(member.height, member.spec.least),
        header: this.header(member),
        sizes: !member.spec.folded && !member.spec.fixed && member.state.shut === null,
        folds: true
      }))
    ]
  }

  /** Tells each divider's height and bounds to screen readers, and takes away one with nothing to resize. */
  private describe(stack = this.stack()): void {
    for (const [index, { spec }] of this.members.entries()) {
      const handle = this.handles.get(spec.id)
      const beside = besideDivider(stack, index + 1)
      if (!handle) {
        continue
      }
      // In a drag it holds the pointer.
      handle.hidden = !beside && !this.drag
      if (beside) {
        const { height, least } = stack[beside.below]!
        const spare = stack
          .slice(0, index + 1)
          .reduce((sum, each) => (each.sizes ? sum + each.height - each.least : sum), 0)
        handle.setAttribute('aria-valuemin', String(Math.round(least)))
        handle.setAttribute('aria-valuemax', String(Math.round(height + spare)))
        handle.setAttribute('aria-valuenow', String(Math.round(height)))
        handle.setAttribute('aria-valuetext', `${Math.round(height)}px`)
      }
    }
  }

  private divider = (id: HeightPanel): number =>
    this.members.findIndex(({ spec }) => spec.id === id) + 1

  /** Draws a divider's move; nothing is kept until `endDrag`. */
  private move(drag: Drag, up: number): void {
    const { heights, folded } = moveDivider(drag.stack, drag.divider, up)
    drag.moved = heights.some((height, index) => height !== drag.stack[index]!.height)
    drag.folded = folded.map((index) => drag.members[index - 1]!)
    for (const [index, member] of drag.members.entries()) {
      member.height = heights[index + 1]!
      const shut = drag.folded.includes(member)
      if (!shut && drag.stack[index + 1]!.sizes) {
        member.element.style.setProperty('--panel-height', `${member.height}px`)
        // From here what is in it uses the room.
        member.element.toggleAttribute(
          'data-panel-sized',
          member.height !== drag.stack[index + 1]!.height ||
            keptPanelHeight(member.spec.id) !== null
        )
      }
      if (drag.stack[index + 1]!.sizes) {
        this.setState(member, { shut: shut ? 'dragged' : null, canOpen: false })
      }
    }
    this.describe()
    this.listeners.notify()
  }

  private begin = (id: HeightPanel): Drag => ({
    divider: this.divider(id),
    stack: this.stack(),
    members: this.members,
    moved: false,
    folded: []
  })

  private endDrag(): void {
    const { drag } = this
    this.drag = null
    if (!drag?.moved) {
      this.layout()
      return
    }
    const sized = drag.members.filter(
      (member, index) => drag.stack[index + 1]!.sizes && !drag.folded.includes(member)
    )
    // In a column too low for what they had, the others would else take their room back.
    const short = sized.some(({ spec, height }) => (keptPanelHeight(spec.id) ?? 0) > height)
    for (const { spec } of drag.folded) {
      spec.fold()
    }
    keepPanelHeights(
      Object.fromEntries(
        sized
          .filter(
            (member) =>
              short || member.height !== drag.stack[drag.members.indexOf(member) + 1]!.height
          )
          .map(({ spec, height }) => [spec.id, Math.round(height)])
      )
    )
  }

  startDrag(id: HeightPanel, event: PointerEvent): void {
    const handle = this.handles.get(id)
    if (!handle || this.drag) {
      return
    }
    const drag = this.begin(id)
    const from = event.clientY
    const ended = new AbortController()
    const { signal } = ended
    this.drag = drag
    handle.setPointerCapture(event.pointerId)
    handle.setAttribute('data-dragging', '')
    // A page under the pointer would take the drag, and a shell would print its lines anew for every height.
    const releases = [acquireWebviewsDragPassthrough(), holdPtyResizesForPanelDrag()]
    const stop = (): void => {
      if (signal.aborted) {
        return
      }
      ended.abort()
      handle.removeAttribute('data-dragging')
      if (this.drag === drag) {
        this.endDrag()
      }
      for (const release of releases) {
        release()
      }
    }
    handle.addEventListener(
      'pointermove',
      ({ clientY, buttons }) => {
        if (buttons === 0 || this.drag !== drag) {
          stop()
        } else {
          this.move(drag, from - clientY)
        }
      },
      { signal }
    )
    handle.addEventListener('lostpointercapture', stop, { signal })
    window.addEventListener('blur', stop, { signal })
  }

  /** By keyboard it stops at the least height. */
  step(id: HeightPanel, up: number): void {
    if (this.drag) {
      return
    }
    const drag = this.begin(id)
    drag.stack = drag.stack.map((panel) => ({ ...panel, folds: false }))
    this.drag = drag
    this.move(drag, up)
    this.endDrag()
  }

  /** Both panels beside the divider go back to their automatic height. */
  reset(id: HeightPanel): void {
    const beside = besideDivider(this.stack(), this.divider(id))
    if (beside) {
      const ids = [beside.above, beside.below].flatMap(
        (index) => this.members[index - 1]?.spec.id ?? []
      )
      keepPanelHeights(Object.fromEntries(ids.map((each) => [each, null])))
    }
  }

  open(id: HeightPanel): void {
    this.insists.add(id)
    this.layout()
  }
}

const columns = new WeakMap<Element, PanelColumn>()

export function panelColumn(element: HTMLElement): PanelColumn {
  let column = columns.get(element)
  if (!column) {
    column = new PanelColumn(element)
    columns.set(element, column)
  }
  return column
}

export function leavePanelColumn(element: HTMLElement, id: HeightPanel): void {
  if (columns.get(element)?.leave(id)) {
    columns.delete(element)
  }
}
export type { PanelColumn }
