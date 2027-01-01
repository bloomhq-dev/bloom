import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject
} from 'react'
import {
  leavePanelColumn,
  panelColumn,
  type PanelColumn,
  type PanelSpec,
  type PanelState
} from './panel-column'

const OPEN: PanelState = { shut: null, canOpen: false }
const nothing = (): void => {}

/** Takes a place among the panels of its column, which then sets its `--panel-height`. */
export function usePanelHeight(
  root: RefObject<HTMLElement | null>,
  spec: PanelSpec
): PanelState & { column: PanelColumn | null; open: () => void } {
  const [column, setColumn] = useState<PanelColumn | null>(null)
  const latest = useRef(spec)
  const { id, folded, least, fixed, yields, shows } = spec
  useLayoutEffect(() => {
    latest.current = spec
  })
  useLayoutEffect(() => {
    const panel = root.current
    const parent = panel?.parentElement
    if (!panel || !parent) {
      return
    }
    const joined = panelColumn(parent)
    joined.join(panel, latest.current)
    setColumn(joined)
    return () => leavePanelColumn(parent, id)
  }, [id, root])
  useLayoutEffect(() => {
    column?.update(latest.current)
  }, [column, fixed, folded, least, shows, yields])
  const state = useSyncExternalStore(
    column?.subscribe ?? (() => nothing),
    () => column?.state(id) ?? OPEN
  )
  const open = useCallback(() => column?.open(id), [column, id])
  return { ...state, column, open }
}
