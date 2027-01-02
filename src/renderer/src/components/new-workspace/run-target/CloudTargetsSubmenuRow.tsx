import { useState, type RefObject } from 'react'
import { Cloud } from 'lucide-react'
import { CloudSideList, type SideListOpenedBy } from '@/components/cloud-machines/CloudSideList'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { COMBOBOX_POPOVER_SURFACE } from '../type-ahead/type-ahead-combobox-styles'
import { RunTargetRow } from './RunTargetComboboxRow'
import type { RunTargetHostOption } from './run-target-options'

/** The row "Cloud machines" and, beside it, the providers. */
export function CloudTargetsSubmenuRow({
  openedBy,
  onOpenedBy,
  options,
  selectedHostId,
  armed,
  optionId,
  pointerIsComing,
  onArm,
  onReturnFocus,
  onSelectHost
}: {
  openedBy: SideListOpenedBy
  onOpenedBy: (by: SideListOpenedBy) => void
  options: readonly RunTargetHostOption[]
  selectedHostId: string | null
  armed: boolean
  optionId: string | undefined
  pointerIsComing: RefObject<boolean>
  onArm: () => void
  onReturnFocus: () => void
  onSelectHost: (option: RunTargetHostOption) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const chosen = options.find(({ id }) => id === selectedHostId)
  return (
    <CloudSideList
      openedBy={openedBy}
      onOpenedBy={(by) => {
        setHoveredId(null)
        onOpenedBy(by)
      }}
      role="listbox"
      className={cn('w-76 p-0', COMBOBOX_POPOVER_SURFACE)}
      pointerIsComing={pointerIsComing}
      onReturnFocus={onReturnFocus}
      row={
        <RunTargetRow
          icon={<Cloud className="size-3.5 shrink-0 text-muted-foreground" />}
          label={t('cloudMachines.groupCloud', 'Cloud machines')}
          detail=""
          line={chosen?.label}
          armed={armed}
          current={chosen !== undefined}
          optionId={optionId}
          submenu
          onArm={onArm}
          onCommit={() => onOpenedBy('pointer')}
        />
      }
    >
      {options.map((option) => (
        <RunTargetRow
          key={option.id}
          icon={option.icon}
          label={option.label}
          detail={option.detail}
          line={option.line}
          armed={hoveredId === option.id}
          current={option.id === selectedHostId}
          ticked={option.id === selectedHostId}
          dimmed={!option.available}
          disabled={!option.onSelect}
          keyboardFocusable={Boolean(option.onSelect)}
          optionId={undefined}
          onArm={() => setHoveredId(option.id)}
          onCommit={() => onSelectHost(option)}
        />
      ))}
    </CloudSideList>
  )
}
