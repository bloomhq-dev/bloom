import React from 'react'
import { PLACE_GROUP_HEADING } from '@/components/cloud-machines/place-group-heading'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { HostRowIcon } from '../../host-picker/host-row-icon'
import { CloudTargetsSubmenuRow } from './CloudTargetsSubmenuRow'
import { RunTargetRow } from './RunTargetComboboxRow'
import { RecipesSubmenuRow } from './RunTargetSubmenus'
import type { SideListOpenedBy } from '@/components/cloud-machines/CloudSideList'
import type {
  EphemeralVmRecipeOption,
  RunTargetHostOption,
  RunTargetRowModel
} from './run-target-options'

/** The scrolling rows of the run-target picker; Add host is pinned below them. */
export default function RunTargetRowList({
  rows,
  armedKey,
  listId,
  selectedHostId,
  selectedRecipeId,
  matchedRecipes,
  recipesOpen,
  cloudsOpenedBy,
  pointerIsComing,
  onArm,
  onRecipesOpenChange,
  onCloudsOpenedBy,
  onReturnFocus,
  onSelectHost,
  onSelectRecipe
}: {
  rows: readonly RunTargetRowModel[]
  armedKey: string | null
  listId: string
  selectedHostId: string | null
  selectedRecipeId: string | null
  matchedRecipes: readonly EphemeralVmRecipeOption[]
  recipesOpen: boolean
  cloudsOpenedBy: SideListOpenedBy
  pointerIsComing: React.RefObject<boolean>
  onArm: (key: string, submenu: 'recipes' | 'clouds' | null) => void
  onCloudsOpenedBy: (by: SideListOpenedBy) => void
  onReturnFocus: () => void
  onRecipesOpenChange: (open: boolean) => void
  onSelectHost: (option: RunTargetHostOption) => void
  onSelectRecipe: (recipeId: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const labelCounts = new Map<string, number>()
  for (const row of rows) {
    if (row.kind === 'host') {
      labelCounts.set(row.option.label, (labelCounts.get(row.option.label) ?? 0) + 1)
    }
  }

  const drawRow = (row: RunTargetRowModel): React.JSX.Element | null => {
    if (row.kind === 'add-host' || row.kind === 'manage-hosts') {
      return null
    }
    const armed = armedKey === row.key
    const optionId = armed ? `${listId}-armed` : undefined
    if (row.kind === 'host') {
      const { option } = row
      const select = () => onSelectHost(option)
      return (
        <RunTargetRow
          key={row.key}
          icon={option.icon ?? <HostRowIcon hostId={option.hostId} />}
          label={option.label}
          detail={option.detail}
          description={option.description}
          line={option.line}
          armed={armed}
          current={option.id === selectedHostId}
          dimmed={!option.available}
          disabled={!option.onSelect && !option.trailing}
          stacked={(labelCounts.get(option.label) ?? 0) > 1}
          optionId={optionId}
          onArm={() => onArm(row.key, null)}
          onCommit={select}
          trailing={option.trailing?.(select)}
        />
      )
    }
    if (row.kind === 'clouds') {
      return (
        <div key={row.key} className="pt-1">
          <CloudTargetsSubmenuRow
            openedBy={cloudsOpenedBy}
            onOpenedBy={onCloudsOpenedBy}
            options={row.options}
            selectedHostId={selectedHostId}
            armed={armed}
            optionId={optionId}
            pointerIsComing={pointerIsComing}
            onArm={() => onArm(row.key, 'clouds')}
            onReturnFocus={onReturnFocus}
            onSelectHost={onSelectHost}
          />
        </div>
      )
    }
    return (
      <RecipesSubmenuRow
        key={row.key}
        open={recipesOpen}
        onOpenChange={onRecipesOpenChange}
        armed={armed}
        optionId={optionId}
        recipes={matchedRecipes}
        selectedRecipeId={selectedRecipeId}
        onArm={() => onArm(row.key, 'recipes')}
        onSelectRecipe={onSelectRecipe}
      />
    )
  }
  const clouds = rows.filter(isCloudRow)
  if (clouds.length === 0 && !rows.some(({ kind }) => kind === 'clouds')) {
    return <>{rows.map(drawRow)}</>
  }
  const computers = rows.filter((row) => row.kind === 'host' && !isCloudRow(row))
  const others = rows.filter((row) => row.kind !== 'host')
  const groups = [
    { name: t('cloudMachines.groupComputers', 'Your computers'), rows: computers },
    { name: t('cloudMachines.groupCloud', 'Cloud machines'), rows: clouds }
  ].filter((group) => group.rows.length > 0)
  return (
    <>
      {groups.map((group) => (
        <div key={group.name} role="group" aria-label={group.name}>
          <div aria-hidden className={cn(PLACE_GROUP_HEADING, 'px-2.5')}>
            {group.name}
          </div>
          {group.rows.map(drawRow)}
        </div>
      ))}
      {others.map(drawRow)}
    </>
  )
}

const isCloudRow = (row: RunTargetRowModel): boolean =>
  row.kind === 'host' && row.option.isCloud === true
