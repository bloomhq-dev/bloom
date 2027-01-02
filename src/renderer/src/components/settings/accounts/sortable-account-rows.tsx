import { useMemo, useState } from 'react'
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import type { Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { AccountOrderMovesContext } from './account-card-menu-context'

export type SavedAccountReorder<T> = {
  label: (account: T) => string
  move: (ids: string[]) => void
  saving?: boolean
}

const ACCOUNT_ROWS_POINTER_SENSOR_OPTIONS = { activationConstraint: { distance: 5 } }

export function SortableAccountRows<T extends { id: string }>({
  accounts,
  renderAccount,
  reorder,
  t
}: {
  accounts: readonly T[]
  renderAccount: (account: T, orderHandle?: React.ReactNode) => React.ReactNode
  reorder: SavedAccountReorder<T>
  t: Translate
}): React.JSX.Element {
  const sensors = useSensors(useSensor(PointerSensor, ACCOUNT_ROWS_POINTER_SENSOR_OPTIONS))
  const [ids, setIds] = useState(() => accounts.map(({ id }) => id))
  // dnd-kit rebuilds each row’s sortable metadata when the items array changes identity.
  if (ids.length !== accounts.length || accounts.some(({ id }, index) => id !== ids[index])) {
    setIds(accounts.map(({ id }) => id))
  }
  const move = (from: number, to: number): void => {
    if (!reorder.saving && from >= 0 && to >= 0 && from !== to && to < ids.length) {
      reorder.move(arrayMove(ids, from, to))
    }
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over) {
          move(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)))
        }
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {accounts.map((account, index) => (
          <SortableAccountRow
            key={account.id}
            id={account.id}
            label={reorder.label(account)}
            saving={reorder.saving ?? false}
            moveUp={index > 0 ? () => move(index, index - 1) : undefined}
            moveDown={index < ids.length - 1 ? () => move(index, index + 1) : undefined}
            render={(handle) => renderAccount(account, handle)}
            t={t}
          />
        ))}
      </SortableContext>
    </DndContext>
  )
}

function SortableAccountRow({
  id,
  label,
  saving,
  moveUp,
  moveDown,
  render,
  t
}: {
  id: string
  label: string
  saving: boolean
  moveUp?: () => void
  moveDown?: () => void
  render: (handle: React.ReactNode) => React.ReactNode
  t: Translate
}): React.JSX.Element {
  const { setNodeRef, setActivatorNodeRef, listeners, transform, transition, isDragging } =
    useSortable({ id, disabled: saving })
  const moves = useMemo(() => ({ disabled: saving, moveUp, moveDown }), [moveDown, moveUp, saving])
  return (
    // The in-card scroller's row count lands on this wrapper, not the card inside.
    <div
      ref={setNodeRef}
      data-settings-row=""
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(isDragging && 'relative z-10 opacity-80')}
    >
      <AccountOrderMovesContext.Provider value={moves}>
        {render(
          <span
            ref={setActivatorNodeRef}
            // The keyboard moves a row from its three-dots menu.
            aria-hidden="true"
            title={t('accounts.order.drag', 'Drag to set priority')}
            data-account-order-handle={label}
            onPointerDown={(event) => listeners?.onPointerDown?.(event)}
            className={cn(
              'grid size-6 touch-none place-items-center text-muted-foreground/60',
              saving ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
            )}
          >
            <GripVertical className="size-3.5" />
          </span>
        )}
      </AccountOrderMovesContext.Provider>
    </div>
  )
}
