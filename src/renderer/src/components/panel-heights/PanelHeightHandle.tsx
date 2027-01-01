import { useCallback } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type { PanelColumn } from './panel-column'
import type { HeightPanel } from './share-panel-heights'

const KEY_STEP = 16
const KEY_BIG_STEP = 64

/** The space above a panel: it resizes the panels on both sides, by mouse and keyboard. */
export function PanelHeightHandle({
  id,
  column,
  label
}: {
  id: HeightPanel
  column: PanelColumn | null
  label: string
}): React.JSX.Element {
  const t = useTranslate()
  const ref = useCallback(
    (handle: HTMLDivElement | null) => {
      column?.setHandle(id, handle)
      return () => column?.setHandle(id, null)
    },
    [column, id]
  )
  return (
    <div
      ref={ref}
      role="separator"
      tabIndex={0}
      aria-orientation="horizontal"
      aria-label={t('studio.panelHeight', 'Height of {{panel}}', { panel: label })}
      data-look-divider="above"
      onPointerDown={(event) => {
        if (event.button === 0) {
          // No focus: its line would stay after a drag.
          event.preventDefault()
          event.currentTarget.blur()
          column?.startDrag(id, event.nativeEvent)
        }
      }}
      onDoubleClick={() => column?.reset(id)}
      onKeyDown={(event) => {
        if (event.metaKey || event.ctrlKey || event.altKey) {
          return
        }
        const step = event.shiftKey ? KEY_BIG_STEP : KEY_STEP
        const up = { ArrowUp: step, ArrowDown: -step, Home: -Infinity, End: Infinity }[event.key]
        if (up !== undefined) {
          event.preventDefault()
          event.stopPropagation()
          column?.step(id, up)
        }
      }}
    />
  )
}
