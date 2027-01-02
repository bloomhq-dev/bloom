import { cn } from '@/lib/class-names'
import { translateClaudeBuiltinModelDescription } from '#shared/agent-session/options/catalog-providers/agent-session-option-catalog-claude-codex'
import { translateGrokBuiltinModelDescription } from '#shared/agent-session/options/catalog-providers/agent-session-option-catalog-grok'
import type { Translate } from '@/i18n/use-translate'

/** What the maker says of a model in a few words; nothing where it says nothing. */
export function modelLine(
  agent: string,
  model: { id: string; label: string; description?: string },
  t: Translate
): string | undefined {
  const said = model.description?.trim()
  const line =
    agent === 'claude'
      ? translateClaudeBuiltinModelDescription(model.id, said, t)
      : agent === 'grok'
        ? translateGrokBuiltinModelDescription(model.id, said, t)
        : said
  return line && line !== model.label ? line : undefined
}

/**
 * The model list of a menu, as high as its rows. Names with a line stand in two columns; up to three
 * beside the steps have it under the name. Names alone fill the width by standing side by side.
 */
export const modelMenuListClass = ({
  count,
  hasLines
}: {
  /** Null for search results. */
  count: number | null
  hasLines: boolean
}): string =>
  cn(
    // A row that is no model, such as the one that unfolds older ones, starts under the names.
    'min-h-9 scroll-py-1 overflow-x-hidden [&_[cmdk-item]:not([data-current])]:pl-9!',
    count === null
      ? 'max-h-[min(20rem,50vh)] [&_[cmdk-item]]:gap-2! [&_[cmdk-item][cmdk-item]]:pl-3!'
      : 'max-h-[17rem] @xl/menu:group-data-[menu-columns=true]/columns:max-h-[14.5rem]',
    count !== null &&
      hasLines &&
      '[&_[cmdk-group-items]]:grid [&_[cmdk-group-items]]:grid-cols-[2.25rem_minmax(0,max-content)_minmax(0,1fr)] [&_[cmdk-item]]:col-span-3 [&_[data-current]]:grid [&_[data-current]]:grid-cols-subgrid',
    count !== null &&
      hasLines &&
      count <= 3 &&
      '@xl/menu:group-data-[menu-columns=true]/columns:[&_[data-current]]:h-9 @xl/menu:group-data-[menu-columns=true]/columns:[&_[data-current]]:grid-cols-[2.25rem_minmax(0,1fr)] @xl/menu:group-data-[menu-columns=true]/columns:[&_[data-current]]:content-center @xl/menu:group-data-[menu-columns=true]/columns:[&_[data-current]>:first-child]:row-span-2',
    count !== null &&
      !hasLines &&
      count > 3 &&
      '@xl/menu:group-data-[menu-columns=false]/columns:max-h-[22.5rem] @xl/menu:group-data-[menu-columns=false]/columns:[&_[cmdk-group-items]]:columns-2 @xl/menu:group-data-[menu-columns=false]/columns:[&_[cmdk-group-items]]:gap-1 [&_[cmdk-item]]:break-inside-avoid'
  )
