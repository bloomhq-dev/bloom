import { hasUsageData } from '#shared/agent-usage/display/usage-provider-windows'
import {
  readingLimits,
  formatUsageTime,
  type UsageLimit
} from '../status-bar/usage/limits/usage-limits'
import type { UsageSubject } from './usage-page-model'
import { decidingLimit } from './usage-limit-columns'
import { subjectName, type UsageWording } from './usage-words'

type Told = { name: string; limit: UsageLimit }

/** Every limit with a forecast; the one that ends first comes first. */
function toldLimits(subjects: readonly UsageSubject[], words: UsageWording): Told[] {
  return subjects.flatMap((subject) =>
    subject.reading
      ? readingLimits(subject.reading, words, words.t)
          .limits.filter(({ forecast }) => forecast !== null)
          .map((limit) => ({ name: subjectName(subject, words.t), limit }))
      : []
  )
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
  const full = subjects.filter(
    ({ reading }) => reading && decidingLimit(reading, words)?.forecast?.kind === 'used'
  )
  const told = toldLimits(subjects, words)
  const ending = told.filter(({ limit }) => limit.forecast?.kind === 'used-up')
  const names = [...new Set(ending.map(({ name }) => name))]
  const first = ending[0]
  const sentence =
    full.length > 0
      ? t('usagePage.answer.full', '{{name}} is used up until it resets.', {
          name: new Intl.ListFormat(words.locale).format(
            full.map((subject) => subjectName(subject, words.t))
          )
        })
      : first
        ? names.length > 1
          ? t(
              'usagePage.answer.several',
              'At this pace these are used up before they reset: {{names}}.',
              {
                names: new Intl.ListFormat(words.locale).format(names)
              }
            )
          : t('usagePage.answer.one', 'At this pace {{name}} is {{words}}, before it resets.', {
              name: first.name,
              words: first.limit.forecast?.words ?? ''
            })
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
