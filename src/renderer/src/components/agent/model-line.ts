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

/** How the `rows` list of a menu lays its rows out (`command-list-variants.ts`). */
export const modelRowsLayout = (
  /** Null for search results. */
  count: number | null,
  hasLines: boolean
): 'results' | 'lines' | 'few-lines' | 'names' | 'many-names' =>
  count === null
    ? 'results'
    : hasLines
      ? count <= 3
        ? 'few-lines'
        : 'lines'
      : count > 3
        ? 'many-names'
        : 'names'
