import { hasUsageData } from '#shared/agent-usage/display/usage-provider-windows'
import {
  readingLimits,
  formatUsageTime,
  type UsageLimit
} from '../status-bar/usage/limits/usage-limits'
import type { UsageSubject } from './usage-page-model'
import { decidingLimit, endsAt } from './usage-limit-columns'
import { subjectName, type UsageWording } from './usage-words'

type Told = { name: string; limit: UsageLimit }

/** Every limit with a forecast, the one that ends first in front, each by a name that tells which it is. */
function toldLimits(subjects: readonly UsageSubject[], words: UsageWording): Told[] {
  return subjects
    .flatMap((subject) => {
      const { reading } = subject
      if (!reading) {
        return []
      }
      const agent = subjectName(subject, words.t)
      const { limits } = readingLimits(reading, words, words.t)
      const own = decidingLimit(reading, words)
      const agentIsFull = own?.forecast?.kind === 'used'
      return limits
        .filter((limit) => limit.forecast !== null && (!agentIsFull || limit.id === own.id))
        .map((limit) => ({
          name:
            limits.length > 1 && !(agentIsFull && limit.id === own.id)
              ? words.t('usagePage.answer.limitOf', '{{name}} ({{limit}})', {
                  name: agent,
                  limit: limit.label
                })
              : agent,
          limit
        }))
    })
    .sort((a, b) => endsAt(a.limit) - endsAt(b.limit))
}

/** The page's answer in one sentence: can I go on like this? */
export function UsageAnswer({
  subjects,
  words
}: {
  subjects: readonly UsageSubject[]
  words: UsageWording
}): React.JSX.Element | null {
  const { t } = words
  const read = subjects.flatMap(({ reading }) =>
    reading && hasUsageData(reading) ? [reading.updatedAt] : []
  )
  if (read.length === 0) {
    return null
  }
  const told = toldLimits(subjects, words)
  const namesOf = (kind: 'used' | 'used-up'): string[] => [
    ...new Set(told.filter(({ limit }) => limit.forecast?.kind === kind).map(({ name }) => name))
  ]
  const list = new Intl.ListFormat(words.locale)
  const [full, ending] = [namesOf('used'), namesOf('used-up')]
  const first = told.find(({ limit }) => limit.forecast?.kind === 'used-up')
  const sentences = [
    full.length > 0 &&
      t('usagePage.answer.full', '{{name}} is used up until it resets.', {
        name: list.format(full)
      }),
    ending.length > 1
      ? t(
          'usagePage.answer.several',
          'At this pace these are used up before they reset: {{names}}.',
          { names: list.format(ending) }
        )
      : first &&
        t('usagePage.answer.one', 'At this pace {{name}} is {{words}}, before it resets.', {
          name: first.name,
          words: first.limit.forecast?.words ?? ''
        })
  ].filter(Boolean)
  const sentence =
    sentences.length > 0
      ? sentences.join(' ')
      : told.length > 0
        ? t('usagePage.answer.lasts', 'At this pace every limit lasts until it resets.')
        : t('usagePage.answer.early', 'It is too early to say how long your limits last.')
  return (
    <section className="space-y-1">
      <p className="max-w-[60ch] text-[17px] leading-snug font-semibold text-balance">{sentence}</p>
      <p className="text-[13px] text-muted-foreground">
        {t(
          'usagePage.answer.note',
          'An estimate, from the pace so far. The small line in a bar shows how much of the time has passed. Limits read at {{time}}.',
          { time: formatUsageTime(Math.max(...read), words) }
        )}
      </p>
    </section>
  )
}
