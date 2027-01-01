import type {
  BotItemJobCost,
  JobCost,
  JobCostAgent,
  JobCostAmount,
  JobCostSum
} from '#shared/job-costs/job-cost'
import { formatApiSpendUsd } from '#shared/agent-usage/display/api-spend-format'
import { formatContextTokenCount } from '#shared/native-chat/native-chat-context-usage-summary'
import { getIntlLocale } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'

const PROVIDER_NAMES = { claude: 'Claude', codex: 'Codex' } as const

type LimitAmount = Extract<JobCostAmount, { kind: 'limit' }>

function shareWords({ percent, rough }: LimitAmount, t: Translate): string {
  if (rough ? percent < 1 : percent < 0.05) {
    return rough
      ? t('jobCosts.share.underOne', 'less than 1%')
      : t('jobCosts.share.underTenth', 'less than 0.1%')
  }
  return t('jobCosts.share.about', 'about {{percent}}%', {
    percent: (percent < 0.95 ? Math.round(percent * 10) / 10 : Math.round(percent)).toLocaleString(
      getIntlLocale()
    )
  })
}

export function limitName({ limit }: Pick<LimitAmount, 'limit'>, t: Translate): string {
  switch (limit) {
    case 'session':
      return t('jobCosts.limitName.session', '5-hour limit')
    case 'weekly':
      return t('jobCosts.limitName.weekly', 'weekly limit')
    case 'monthly':
      return t('jobCosts.limitName.monthly', 'monthly limit')
  }
}

const limitsOf = ({ amounts }: JobCostSum): LimitAmount[] =>
  amounts.filter((amount) => amount.kind === 'limit')

function namedShareWords(amount: LimitAmount, t: Translate): string {
  const provider = PROVIDER_NAMES[amount.provider]
  const share = shareWords(amount, t)
  return amount.place === null
    ? t('jobCosts.limit.provider', '{{provider}} {{share}}', { provider, share })
    : t('jobCosts.limit.providerOnComputer', '{{provider}} on {{computer}} {{share}}', {
        provider,
        computer: amount.place,
        share
      })
}

function limitWords(limits: readonly LimitAmount[], t: Translate): string {
  const [first, ...others] = limits
  if (!first) {
    return ''
  }
  const limit = limitName(first, t)
  if (others.length === 0) {
    const share = shareWords(first, t)
    return first.place === null
      ? t('jobCosts.limit.plain', '{{share}} of the {{limit}}', { share, limit })
      : t('jobCosts.limit.onComputer', '{{share}} of the {{limit}} on {{computer}}', {
          share,
          limit,
          computer: first.place
        })
  }
  if (others.some((other) => other.limit !== first.limit)) {
    return limits
      .map((amount) =>
        t('jobCosts.limit.plain', '{{share}} of the {{limit}}', {
          share: namedShareWords(amount, t),
          limit: limitName(amount, t)
        })
      )
      .join(', ')
  }
  return t('jobCosts.limit.several', '{{limit}}: {{shares}}', {
    limit,
    shares: limits.map((amount) => namedShareWords(amount, t)).join(', ')
  })
}

function sumWords(sum: JobCostSum, limits: string, t: Translate): string {
  if (sum.amounts.length === 0) {
    return t('jobCosts.unknown', 'cost not known')
  }
  const rest = sum.amounts.flatMap((amount) =>
    amount.kind === 'money'
      ? [formatApiSpendUsd(amount.usd, getIntlLocale())]
      : amount.kind === 'tokens'
        ? [
            t('jobCosts.tokens', '{{tokens}} tokens', {
              tokens: formatContextTokenCount(amount.tokens)
            })
          ]
        : []
  )
  const part = sum.unknown ? t('jobCosts.partUnknown', 'part not known') : ''
  return [limits, ...rest, part].filter(Boolean).join(', ')
}

/** Limits of different sign-ins are never added up, so each is named once there are more. */
export const jobCostWords = (sum: JobCostSum, t: Translate): string =>
  sumWords(sum, limitWords(limitsOf(sum), t), t)

/** An agent's own figure; the line above it already says what the shares are of. */
export function jobCostAgentWords(
  agent: JobCostSum & Pick<JobCostAgent, 'name' | 'place'>,
  job: JobCostSum,
  t: Translate
): string {
  const several = limitsOf(job).length > 1
  const shares = limitsOf(agent).map((amount) =>
    several && (agent.name !== PROVIDER_NAMES[amount.provider] || agent.place !== amount.place)
      ? namedShareWords(amount, t)
      : shareWords(amount, t)
  )
  return sumWords(agent, shares.join(', '), t)
}

export function workedTimeWords(workedMs: number, t: Translate): string {
  const minutes = Math.round(workedMs / 60_000)
  if (minutes < 1) {
    return t('jobCosts.time.underMinute', 'less than a minute')
  }
  const hours = Math.floor(minutes / 60)
  const parts: string[] = []
  if (hours > 0) {
    parts.push(
      t('jobCosts.time.hours', '{{count}} hours', {
        count: hours,
        defaultValue_one: '{{count}} hour'
      })
    )
  }
  if (minutes % 60 > 0) {
    parts.push(
      t('jobCosts.time.minutes', '{{count}} minutes', {
        count: minutes % 60,
        defaultValue_one: '{{count}} minute'
      })
    )
  }
  return parts.join(' ')
}

export function agentCountWords(count: number, t: Translate): string {
  return t('jobCosts.agents', '{{count}} agents', { count, defaultValue_one: '{{count}} agent' })
}

export function jobCostAgentName({ name, role }: JobCostAgent, t: Translate): string {
  return (
    name ?? (role === 'lead' ? t('jobCosts.thisChat', 'This chat') : t('jobCosts.worker', 'Worker'))
  )
}

export function jobCostAgentDetail(agent: JobCostAgent, t: Translate): string {
  return [
    agent.task,
    agent.tries > 1 ? t('jobCosts.tries', '{{count}} tries', { count: agent.tries }) : null,
    agent.agents > 1
      ? t('jobCosts.withOwnWorkers', 'with its own workers: {{agents}}', {
          agents: agentCountWords(agent.agents, t)
        })
      : null,
    agent.place && t('jobCosts.onComputer', 'on {{computer}}', { computer: agent.place })
  ]
    .filter(Boolean)
    .join(', ')
}

/** Why the figures read as they do. */
export function jobCostNotes(
  job: Pick<JobCost, 'amounts' | 'unknown' | 'agentCount'>,
  t: Translate
) {
  return [
    job.amounts.some((amount) => amount.kind === 'limit')
      ? t('jobCosts.note.about', '“About”, because other chats used the same limit.')
      : null,
    job.amounts.some((amount) => amount.kind === 'money')
      ? t('jobCosts.note.listPrices', 'List prices; your bill can differ.')
      : null,
    job.amounts.some((amount) => amount.kind === 'tokens')
      ? t(
          'jobCosts.note.tokens',
          'Tokens stand where Bloom does not know the share of a limit or a price.'
        )
      : null,
    !job.unknown && job.amounts.length > 0
      ? null
      : job.agentCount === 1
        ? t('jobCosts.note.agentSilent', 'Bloom could not read what this agent used.')
        : t('jobCosts.note.someSilent', 'Bloom could not read what every agent used.')
  ]
    .filter(Boolean)
    .join(' ')
}

export function botItemWorkWords(cost: BotItemJobCost, t: Translate): string {
  return [
    t('jobCosts.item.jobs', '{{count}} jobs', {
      count: cost.jobs,
      defaultValue_one: '{{count}} job'
    }),
    agentCountWords(cost.agentCount, t),
    workedTimeWords(cost.workedMs, t)
  ].join(', ')
}
