import { useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandList
} from '@/components/ui/command'
import { useTranslate } from '@/i18n/use-translate'
import type {
  SessionOptionsCliUpdate,
  SessionOptionSelectChoice
} from '../../../../../../../shared/native-chat/input/native-chat-session-options'
import { nativeChatSessionChoiceLabel } from '../../../../../../../shared/native-chat/input/session-options/native-chat-session-option-labels'
import { nativeChatModelDuplicateNameDetails } from '../../../../../../../shared/native-chat/input/session-options/native-chat-model-duplicate-names'
import {
  nativeChatModelSearchIndex,
  nativeChatModelSearchMatcher,
  nativeChatModelSearchText
} from '../../../../../../../shared/native-chat/input/session-options/native-chat-model-search'
import { sayNativeChatSessionOptionTranslated as say } from './native-chat-session-option-labels-text'
import { NativeChatSessionOptionWriteGroup } from './NativeChatSessionOptionWriteGroup'
import { modelPickerSections } from '../../../../../../../shared/agent-session/options/model-catalog/legacy-agent-models'
import { pickerRowLabel } from '../../../../agent/agent-launch-model-label'
import { routedModelWords } from '#shared/agent-session/options/model-catalog/model-origin'
import { AgentPickerModelRow, type ChosenModel } from '../../../../agent/AgentPickerModelRow'
import { modelLine, modelRowsLayout } from '../../../../agent/model-line'
import { AgentPickerLegacyModelsToggle } from '../../../../agent/AgentPickerLegacyModelsToggle'
import { useLegacyModelsExpanded } from '../../../../agent/use-legacy-models-expanded'
import { useSetupModelHighlight } from '../../../../agent/use-setup-model-highlight'
import { NativeChatModelCliUpdatePrompt } from './NativeChatModelCliUpdatePrompt'
import { resolveModelCliUpdatePrompt } from '#shared/native-chat/input/session-options/native-chat-model-cli-update'

type NativeChatModelComboboxProps = {
  /** Whose models these are; some leave open who runs them. */
  agent?: string
  choices: readonly SessionOptionSelectChoice[]
  currentValue: string | undefined
  /** Choices stay listed and searchable, but cannot be picked. */
  readOnly: boolean
  readOnlyReason: string | null
  /** A write is in flight; the rows take no pick until it settles, and the search stays usable. */
  busy: boolean
  /** Called for every pick, the current model too; the caller decides whether it writes. The list stays as it is. */
  onSelect: (value: string) => void
  /** The chat host's own CLI, too old for models on Orca's list. */
  cliUpdate?: SessionOptionsCliUpdate
  chosen?: ChosenModel
  /** Where the search stands, apart from the list. */
  searchSlot: HTMLElement | null
  onSearching: (searching: boolean) => void
}

export function NativeChatModelCombobox({
  agent = '',
  choices,
  currentValue,
  readOnly,
  readOnlyReason,
  busy,
  onSelect,
  cliUpdate,
  chosen,
  searchSlot,
  onSearching
}: NativeChatModelComboboxProps): React.JSX.Element {
  const t = useTranslate()
  const searchLabel = t('components.native-chat.composer.searchModels', 'Search models…')
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [legacyExpanded, toggleLegacy] = useLegacyModelsExpanded(
    choices.some((choice) => choice.value === currentValue && choice.legacy)
  )
  const matcher = useMemo(() => nativeChatModelSearchMatcher(query), [query])
  // A query of only "/" or "-" filters nothing, so it browses rather than revealing search-only rows.
  const searching = matcher !== null
  // Built on a list's first search and reused after; cmdk asks for every row on every keystroke.
  const searchTexts = searching
    ? nativeChatModelSearchIndex(choices, (choice) => nativeChatSessionChoiceLabel(choice, say))
    : null
  // Why not cmdk's scorer: it matches scattered letters and reorders the host's list.
  const modelChoiceFilter = (value: string, search: string, keywords?: string[]): number => {
    const matches = search === query ? matcher : nativeChatModelSearchMatcher(search)
    if (!matches) {
      return 1
    }
    const text = searchTexts?.get(value) ?? nativeChatModelSearchText([value, ...(keywords ?? [])])
    return matches(text) ? 1 : 0
  }
  const sections = modelPickerSections({
    models: choices,
    current: currentValue,
    query: searching ? query : '',
    expanded: legacyExpanded
  })
  const listedModelIds = useMemo(() => new Set(choices.map((choice) => choice.value)), [choices])
  // A model the CLI already lists is pickable, whatever the list says it needs.
  const promptMatch = useMemo(
    () => resolveModelCliUpdatePrompt(cliUpdate, listedModelIds, query),
    [cliUpdate, listedModelIds, query]
  )
  const duplicateDetails = nativeChatModelDuplicateNameDetails(
    [...sections.rows, ...(sections.legacy?.rows ?? [])],
    (choice) => nativeChatSessionChoiceLabel(choice, say)
  )
  const lineOf = (choice: SessionOptionSelectChoice) =>
    modelLine(agent, { ...choice, id: choice.value }, t)
  const hasLines = sections.rows.some(lineOf)
  const renderChoice = (choice: SessionOptionSelectChoice) => {
    const label = nativeChatSessionChoiceLabel(choice, say)
    const current = choice.value === currentValue
    const routed = routedModelWords(agent, { id: choice.value, label })
    return (
      <AgentPickerModelRow
        key={choice.value}
        value={choice.value}
        source={routed?.source}
        label={routed ? pickerRowLabel(routed.name, routed.source) : label}
        detail={duplicateDetails.get(choice.value)}
        line={lineOf(choice) ?? ''}
        legacy={Boolean(searching && choice.legacy)}
        current={current}
        chosen={chosen}
        disabled={readOnly}
        onSelect={() => onSelect(choice.value)}
      />
    )
  }
  const start =
    currentValue !== undefined &&
    (sections.rows.some((choice) => choice.value === currentValue) ||
      sections.legacy?.rows.some((choice) => choice.value === currentValue))
      ? currentValue
      : undefined
  const highlight = useSetupModelHighlight(list, start, searching ? query : '', choices.length)
  return (
    <div className="contents" onKeyDown={highlight.endKey}>
      <Command
        ref={list}
        surface="inline"
        density="rows"
        // The agent picker's flat surface, so this list matches every other agent's.
        data-agent-launch-setup=""
        label={searchLabel}
        filter={modelChoiceFilter}
        {...highlight.command}
        onKeyDown={highlight.onKeyDown}
      >
        {searchSlot
          ? createPortal(
              <CommandInput
                ref={search}
                variant="field"
                placeholder={searchLabel}
                value={query}
                onValueChange={(next) => {
                  setQuery(next)
                  onSearching(nativeChatModelSearchMatcher(next) !== null)
                }}
              />,
              searchSlot
            )
          : null}
        {readOnly && readOnlyReason ? (
          <div className="px-3 py-1.5 text-xs text-muted-foreground">{readOnlyReason}</div>
        ) : null}
        <CommandList
          variant="rows"
          data-rows={modelRowsLayout(sections.rows.length, hasLines)}
          // cmdk rows override inherited aria-disabled, so announce pending writes on the list too.
          aria-busy={busy}
          // Keep focus in search; model changes can remove or disable the clicked option.
          onMouseDown={(event) => {
            event.preventDefault()
            search.current?.focus()
          }}
        >
          {!promptMatch ? (
            <CommandEmpty>
              {t('components.native-chat.composer.noModelsMatch', 'No models match your search.')}
            </CommandEmpty>
          ) : null}
          {cliUpdate && promptMatch ? (
            <NativeChatModelCliUpdatePrompt match={promptMatch} cliUpdate={cliUpdate} />
          ) : null}
          <NativeChatSessionOptionWriteGroup busy={busy}>
            <CommandGroup>
              {/* One keyed array, so a row moving between sections keeps its highlight. */}
              {[
                ...sections.rows.map(renderChoice),
                <AgentPickerLegacyModelsToggle
                  key="legacy-toggle"
                  total={sections.legacy?.count ?? 0}
                  expanded={legacyExpanded}
                  selection="palette"
                  onToggle={toggleLegacy}
                />,
                ...(sections.legacy?.rows ?? []).map(renderChoice)
              ]}
            </CommandGroup>
          </NativeChatSessionOptionWriteGroup>
        </CommandList>
      </Command>
    </div>
  )
}
