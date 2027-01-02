import type { Translate } from '@/i18n/use-translate'
import type { BotGroupSourceLabels } from '#shared/bots/groups/bot-group-items-scope'

/** What names a place that no group or chat names. */
export const botGroupSourceLabels = (t: Translate): BotGroupSourceLabels => ({
  home: t('bots.items.homeChat', 'Home Chat'),
  chatFallback: t('bots.items.chatFallback', 'Chat'),
  botSettings: t('bots.groups.items.sourceBotSettings', 'Bot settings')
})
