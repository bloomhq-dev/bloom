import type { BotWorkChoices } from '../bots/settings/bot-work-choice-values'
import type { TeamRules } from './team-roles'

const SECOND_LOOK = {
  always:
    "**Second look:** before risky work goes out (a merge, a release, a deletion, a payment, live data or sign-ins), have another worker that didn't do it review it, without asking your owner whether to; then say in one line what it found.",
  never:
    "**Second look:** start no reviewer for finished work and offer none, unless your owner asks for one. What needs your owner's yes still does."
} as const

/** What the person chose on Team, as a bot reads it; `SOUL.md` still wins. Nothing chosen, no line. */
export function teamRuleLines(
  codeWork: BotWorkChoices['codeWork'],
  team: TeamRules | undefined
): string[] {
  const { small, secondLook } = team ?? {}
  return [
    ...(small && codeWork === 'workers'
      ? [
          `**Small jobs:** when you start a worker for a small job (writing or translating a text, looking something up, a list or a summary; no code that ships), add \`--small\`${small.agent ? ` and \`--agent ${small.agent}\`` : ''}: your owner set a model for those. Never for anything else, and not when unsure.`
        ]
      : []),
    ...(secondLook ? [`${SECOND_LOOK[secondLook]} \`SOUL.md\` wins.`] : [])
  ]
}
