// What a bot reaches besides the choices above it, said as it is.
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { botAgentLabel } from '@/components/bots/core/bot-presentation'
import { botToolErrorMessage } from '@/components/bots/tools/bot-tools-client'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useTranslate } from '@/i18n/use-translate'
import { openBotSettings } from '@/lib/bots/settings/bot-settings-open'
import type { Bot } from '#shared/bot-types'
import type { ChangeServices } from './ServiceLevelRow'
import type { BotServicesRead, OwnerNames } from './services-reads'

/** Connections with their own rules on the bot; no call of theirs passes the choices here. */
export function otherConnections(bot: Bot): string[] {
  return [
    bot.slack ? 'Slack' : null,
    bot.github ? 'GitHub' : null,
    bot.linear ? 'Linear' : null,
    bot.google ? 'Google' : null,
    bot.discordServers?.length ? 'Discord' : null,
    bot.teamsCompanies?.length ? 'Microsoft Teams' : null,
    bot.telegramBots?.length ? 'Telegram' : null,
    ...new Set((bot.larkApps ?? []).map(({ region }) => (region === 'feishu' ? 'Feishu' : 'Lark'))),
    ...new Set((bot.pluginAccounts ?? []).map(({ appName }) => appName))
  ].filter((name) => name !== null)
}

function Line({
  title,
  side,
  children
}: {
  title: string
  side?: ReactNode
  children: ReactNode
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <div className="text-[13px]">{title}</div>
        <div className="text-xs text-muted-foreground wrap-anywhere">{children}</div>
      </div>
      {side}
    </div>
  )
}

export function ServiceBotDetails({
  read,
  computer,
  names,
  change
}: {
  read: BotServicesRead
  computer: string
  /** Undefined while it is read. */
  names: OwnerNames | undefined
  change: ChangeServices
}): React.JSX.Element | null {
  const t = useTranslate()
  const [saving, setSaving] = useState(false)
  const { bot, view } = read
  if (!view) {
    return null
  }
  const agent = botAgentLabel(bot.agent)
  const { on, canLeaveOut } = view.owner
  const connections = otherConnections(bot)
  const listed =
    names === undefined
      ? t('services.owner.reading', 'Looking what is there…')
      : names === null
        ? t('services.owner.unknown', 'What is there could not be read.')
        : names.length === 0
          ? t('services.owner.none', 'None are set up now.')
          : t('services.owner.names', 'Set up there: {{names}}.', {
              names: names.map(({ name }) => name).join(', ')
            })
  return (
    <section className="mt-2 border-t border-border pt-2">
      <h4 className="text-xs font-medium text-muted-foreground">
        {t('services.outside', 'Outside these rules')}
      </h4>
      <div className="divide-y divide-border">
        <Line
          title={t('services.owner.title', 'Services of your own {{agent}}', { agent })}
          side={
            canLeaveOut ? (
              <Switch
                checked={on}
                disabled={saving}
                aria-label={t(
                  'services.owner.switch',
                  '{{bot}} gets the services of your own {{agent}}',
                  {
                    bot: bot.name,
                    agent
                  }
                )}
                onCheckedChange={(next) => {
                  setSaving(true)
                  void change(bot, { do: 'owner', on: next })
                    .catch((error: unknown) => toast.error(botToolErrorMessage(error)))
                    .finally(() => setSaving(false))
                }}
              />
            ) : null
          }
        >
          {!canLeaveOut
            ? t(
                'services.owner.cannot',
                '{{bot}} gets these too, as you have them: Bloom can’t leave them out of {{agent}}. {{listed}}',
                { bot: bot.name, agent, listed }
              )
            : on
              ? t(
                  'services.owner.on',
                  '{{bot}} gets these too, as you have them, also what comes with your account there. {{listed}}',
                  { bot: bot.name, listed }
                )
              : t(
                  'services.owner.off',
                  'Off: {{bot}} gets only what stands above, and so do the agents it gives work to and the automations it makes from now on. {{listed}}',
                  {
                    bot: bot.name,
                    listed
                  }
                )}
        </Line>
        <Line
          title={t('services.files.title', 'Files, commands and sign-ins on {{computer}}', {
            computer
          })}
        >
          {t(
            'services.files.text',
            '{{bot}} works there as you. What you are signed in to there, such as gh, it can reach that way too. With commands, or if it may use your screen, it can also get around these choices.',
            { bot: bot.name }
          )}
        </Line>
        {connections.length > 0 ? (
          <Line
            title={connections.join(', ')}
            side={
              <Button
                variant="link"
                size="inlineText"
                className="shrink-0 text-xs"
                onClick={() => openBotSettings(bot, 'connectors')}
              >
                {t('services.connections.open', 'Open')}
              </Button>
            }
          >
            {t('services.connections.text', 'Connected to {{bot}}, with rules of their own.', {
              bot: bot.name
            })}
          </Line>
        ) : null}
      </div>
    </section>
  )
}
