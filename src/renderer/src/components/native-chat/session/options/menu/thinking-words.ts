import {
  isDefaultEffortLevel,
  ULTRACODE_EFFORT
} from '#shared/native-chat/input/session-options/native-chat-effort-levels'
import type { SessionOptionSelectChoice } from '#shared/native-chat/input/native-chat-session-options'
import type { Translate } from '@/i18n/use-translate'

const LEAST = new Set(['none', 'off', 'minimal', 'low'])
const MOST = new Set(['max', 'ultra'])

/** What a level gives. The ends are said only of the level that stands there, so it holds for each
 *  model; a level Bloom does not know says what its maker says of it, or nothing. */
export function thinkingWords(
  level: SessionOptionSelectChoice,
  stops: readonly SessionOptionSelectChoice[],
  t: Translate
): string | null {
  if (isDefaultEffortLevel(level)) {
    return t('modelMenu.thinking.default', 'The level the agent takes by itself')
  }
  const levels = stops.filter(
    (stop) => !isDefaultEffortLevel(stop) && stop.value !== ULTRACODE_EFFORT
  )
  const isLeast = levels[0]?.value === level.value
  const isMost = levels.at(-1)?.value === level.value
  if (isLeast && LEAST.has(level.value)) {
    return t('modelMenu.thinking.least', 'Answers soonest, thinks the least')
  }
  if (isMost && MOST.has(level.value)) {
    return t('modelMenu.thinking.most', 'Thinks the longest, and costs the most')
  }
  switch (level.value) {
    case 'medium':
      return t('modelMenu.thinking.medium', 'Thinks where it helps')
    case 'high':
      return t('modelMenu.thinking.high', 'Thinks longer before it acts')
    case 'xhigh':
    case 'max':
      return t('modelMenu.thinking.xhigh', 'Thinks much longer, and costs more')
    default:
      return level.description ?? null
  }
}
