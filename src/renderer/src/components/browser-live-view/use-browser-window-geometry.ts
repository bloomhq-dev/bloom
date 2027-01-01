import { useEffect, useRef, useState } from 'react'
import { acquireWebviewsDragPassthrough } from '@/lib/browser/guest/webview-drag-passthrough'
import {
  clampLiveBrowserGeometry,
  readLiveBrowserGeometry,
  resizeLiveBrowserGeometry,
  saveLiveBrowserGeometry,
  type LiveBrowserGeometry,
  type LiveBrowserRoom
} from './live-browser-geometry'

const KEY_STEP = 16
const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-KEY_STEP, 0],
  ArrowRight: [KEY_STEP, 0],
  ArrowUp: [0, -KEY_STEP],
  ArrowDown: [0, KEY_STEP]
}

/** React also passes on what happens in its menus, which are drawn outside the window. */
export function isInsideWindow(event: React.SyntheticEvent): boolean {
  return event.target instanceof Node && event.currentTarget.contains(event.target)
}

type Move = { from: LiveBrowserGeometry; dx: number; dy: number; resize: boolean }

/** Moves or resizes with the pointer. The page lets the pointer through meanwhile, or it would keep it. */
function useGeometryDrag(
  geometry: LiveBrowserGeometry | null,
  move: (move: Move, done: boolean) => void
) {
  const drag = useRef<{
    x: number
    y: number
    from: LiveBrowserGeometry
    last: Move | null
    release: () => void
  } | null>(null)
  useEffect(() => () => drag.current?.release(), [])
  return (resize: boolean) => ({
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || !geometry || !isInsideWindow(event)) {
        return
      }
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = {
        x: event.clientX,
        y: event.clientY,
        from: geometry,
        last: null,
        release: acquireWebviewsDragPassthrough()
      }
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const current = drag.current
      if (current) {
        const dx = event.clientX - current.x
        const dy = event.clientY - current.y
        current.last = { from: current.from, dx, dy, resize }
        move(current.last, false)
      }
    },
    onLostPointerCapture: () => {
      const ended = drag.current
      drag.current = null
      ended?.release()
      if (ended?.last) {
        move(ended.last, true)
      }
    }
  })
}

/** Where a window over its room stands, moved and resized by pointer and arrow keys and kept over a restart. */
export function useBrowserWindowGeometry<Room extends LiveBrowserRoom>({
  room,
  first,
  storageKey
}: {
  room: Room | null
  /** Its place the first time. */
  first: (room: Room) => LiveBrowserGeometry
  storageKey: string
}) {
  const [wanted, setWanted] = useState(() => readLiveBrowserGeometry(storageKey))
  const [placed, setPlaced] = useState<LiveBrowserGeometry | null>(null)
  if (room && !placed) {
    setPlaced(wanted ?? first(room))
  }
  // What was chosen is kept, so a room that grows again gives the window its place back.
  const geometry = room && placed ? clampLiveBrowserGeometry(wanted ?? placed, room) : null
  const move = ({ from, dx, dy, resize }: Move, done: boolean): void => {
    if (!room) {
      return
    }
    const next = clampLiveBrowserGeometry(
      resize
        ? resizeLiveBrowserGeometry(from, dx, dy, room)
        : { ...from, left: from.left + dx, top: from.top + dy },
      room
    )
    setWanted(next)
    if (done) {
      saveLiveBrowserGeometry(storageKey, next)
    }
  }
  const dragHandlers = useGeometryDrag(geometry, move)
  const moveWithKeys = (event: React.KeyboardEvent, resize: boolean): void => {
    const step = ARROWS[event.key]
    if (!step || !geometry) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    const [dx, dy] = step
    move({ from: geometry, dx, dy, resize }, true)
  }
  return { geometry, dragHandlers, moveWithKeys }
}
