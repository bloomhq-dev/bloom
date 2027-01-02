import type { Translate } from '@/i18n/use-translate'
import type {
  BotServiceLevel,
  BotServiceQuestion,
  BotServiceUse,
  ServiceFieldKind,
  ServiceToolKind,
  ServiceToolView
} from '#shared/bots/services/bot-services'

export function levelWords(level: BotServiceLevel, t: Translate): string {
  return {
    nothing: t('services.level.nothing', 'Nothing'),
    read: t('services.level.read', 'Read only'),
    ask: t('services.level.ask', 'Ask me first'),
    all: t('services.level.all', 'All'),
    before: t('services.level.before', 'As before')
  }[level]
}

export function kindWords(kind: ServiceToolKind, t: Translate): string {
  return {
    look: t('services.kind.look', 'Looks things up'),
    change: t('services.kind.change', 'Changes or sends'),
    delete: t('services.kind.delete', 'Deletes'),
    any: t('services.kind.any', 'Does anything it is told')
  }[kind]
}

/** "14 to look things up, 9 to change or send, 2 to delete" */
export function toolCounts(tools: readonly ServiceToolView[], t: Translate): string {
  const count = (kind: ServiceToolKind) => tools.filter((tool) => tool.kind === kind).length
  const parts: [number, string][] = [
    [
      count('look'),
      t('services.tools.look', '{{value}} to look things up', { value: count('look') })
    ],
    [
      count('change'),
      t('services.tools.change', '{{value}} to change or send', { value: count('change') })
    ],
    [
      count('delete'),
      t('services.tools.delete', '{{value}} to delete', { value: count('delete') })
    ],
    [
      count('any'),
      t('services.tools.any', '{{value}} for anything it is told', { value: count('any') })
    ]
  ]
  return t('services.tools.counts', 'Tools: {{parts}}', {
    parts: parts
      .filter(([many]) => many > 0)
      .map(([, words]) => words)
      .join(', ')
  })
}

/** Beside the name of a field that holds no text, so 100 and "100" do not look the same. */
export const fieldKindWords = (kind: ServiceFieldKind, t: Translate): string =>
  ({
    number: t('services.question.kindNumber', 'number'),
    switch: t('services.question.kindSwitch', 'yes or no'),
    nothing: t('services.question.kindNothing', 'nothing'),
    parts: t('services.question.kindParts', 'several parts')
  })[kind]

export function questionWords(
  bot: string,
  { kind, serviceName: service }: BotServiceQuestion,
  t: Translate
): string {
  return {
    look: t('services.question.look', '{{bot}} wants to look something up in {{service}}', {
      bot,
      service
    }),
    change: t(
      'services.question.change',
      '{{bot}} wants to change or send something in {{service}}',
      {
        bot,
        service
      }
    ),
    delete: t('services.question.delete', '{{bot}} wants to delete something in {{service}}', {
      bot,
      service
    }),
    any: t('services.question.any', '{{bot}} wants to run something in {{service}}', {
      bot,
      service
    })
  }[kind]
}

/** What happened, after the name of the bot. */
export function lateWords(
  { what, serviceName: service, times }: BotServiceUse,
  t: Translate
): string {
  const words = {
    looked: t('services.lately.looked', 'looked something up in {{service}}', { service }),
    changed: t('services.lately.changed', 'changed or sent something in {{service}}', { service }),
    allowed: t('services.lately.allowed', 'changed something in {{service}}; you said yes', {
      service
    }),
    denied: t('services.lately.denied', 'asked to change something in {{service}}; you said no', {
      service
    }),
    refused: t('services.lately.refused', 'tried something in {{service}} it may not do', {
      service
    }),
    failed: t('services.lately.failed', 'tried something in {{service}}; no good answer came', {
      service
    })
  }[what]
  return times > 1
    ? t('services.lately.times', '{{words}} ({{times}} times)', { words, times })
    : words
}
