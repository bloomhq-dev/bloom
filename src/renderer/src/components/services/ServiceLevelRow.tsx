// One bot with one service: what it may do, and what each tool does.
import { useId, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { botToolErrorMessage } from '@/components/bots/tools/bot-tools-client'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useTranslate } from '@/i18n/use-translate'
import { openBotSettings } from '@/lib/bots/settings/bot-settings-open'
import type { Bot } from '#shared/bot-types'
import {
  BOT_SERVICE_LEVELS,
  type BotServiceChoice,
  type BotServiceView,
  type ServiceToolKind,
  type ServiceToolView
} from '#shared/bots/services/bot-services'
import type { ServiceChange } from './services-reads'
import { offTools } from './services-groups'
import { kindWords, levelWords, toolCounts } from './services-words'

export type ChangeServices = (bot: Bot, change: ServiceChange) => Promise<void>

const KINDS: readonly ServiceToolKind[] = ['look', 'change', 'delete', 'any']
const failed = (error: unknown): void => void toast.error(botToolErrorMessage(error))

function LevelControl({
  bot,
  service,
  change
}: {
  bot: Bot
  service: BotServiceView
  change: ChangeServices
}): React.JSX.Element {
  const t = useTranslate()
  const [saving, setSaving] = useState<BotServiceChoice | null>(null)
  const isChoice = (value: string): value is BotServiceChoice =>
    BOT_SERVICE_LEVELS.some((level) => level === value)
  return (
    <ToggleGroup
      type="single"
      variant="segmented-pill"
      aria-label={t('services.levelOf', 'What {{bot}} may do with {{service}}', {
        bot: bot.name,
        service: service.name
      })}
      value={saving ?? service.level}
      disabled={saving !== null}
      onValueChange={(level) => {
        if (isChoice(level)) {
          setSaving(level)
          void change(bot, { do: 'level', service: service.key, level })
            .catch(failed)
            .finally(() => setSaving(null))
        }
      }}
    >
      {BOT_SERVICE_LEVELS.map((level) => (
        <ToggleGroupItem key={level} value={level} className="h-6">
          {levelWords(level, t)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

function ChangedTool({ tool }: { tool: ServiceToolView }): React.JSX.Element | null {
  const t = useTranslate()
  return tool.off ? (
    <div className="mt-1 flex flex-col gap-1 rounded-md bg-agent-question/9 px-2.5 py-1.5 text-xs">
      {tool.off.why === 'changed' ? (
        <p className="whitespace-pre-wrap wrap-anywhere text-muted-foreground">
          {t('services.changed.before', 'It said: {{text}}', { text: tool.off.before ?? '' })}
        </p>
      ) : null}
      <p className="whitespace-pre-wrap wrap-anywhere">
        {tool.off.why === 'new'
          ? t('services.changed.new', 'New. It says: {{text}}', { text: tool.off.now })
          : t('services.changed.now', 'It says now: {{text}}', { text: tool.off.now })}
      </p>
    </div>
  ) : null
}

function ToolRow({
  bot,
  service,
  tool,
  change
}: {
  bot: Bot
  service: BotServiceView
  tool: ServiceToolView
  change: ChangeServices
}): React.JSX.Element {
  const t = useTranslate()
  const isKind = (value: string): value is ServiceToolKind => KINDS.some((kind) => kind === value)
  return (
    <li className="py-1.5">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1 text-xs wrap-anywhere">{tool.title ?? tool.name}</span>
        <Select
          value={tool.kind}
          onValueChange={(kind) => {
            if (isKind(kind)) {
              void change(bot, { do: 'kind', service: service.key, tool: tool.name, kind }).catch(
                failed
              )
            }
          }}
        >
          <SelectTrigger
            size="sm"
            className="w-46 shrink-0 text-xs data-[size=sm]:h-6"
            aria-label={t('services.kindOf', 'What {{tool}} does', {
              tool: tool.title ?? tool.name
            })}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {KINDS.map((kind) => (
              <SelectItem key={kind} value={kind}>
                {kindWords(kind, t)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <ChangedTool tool={tool} />
    </li>
  )
}

export function ServiceLevelRow({
  picture,
  name,
  note,
  bot,
  service,
  change,
  open,
  setOpen,
  stacked = false
}: {
  picture: ReactNode
  name: string
  /** Muted, after the name: its computer, or an address that differs. */
  note?: string | null
  bot: Bot
  service: BotServiceView
  change: ChangeServices
  /** Whether its tools are listed. */
  open: boolean
  setOpen: (open: boolean) => void
  /** In a narrow place: the choice always stands below the name, on its left edge. */
  stacked?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const listId = useId()
  const off = offTools(service)
  const used = service.level !== 'nothing' && service.level !== 'before'
  return (
    <div className="py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="flex w-6 shrink-0 justify-center">{picture}</span>
        <span className="min-w-32 flex-1 text-[13px] wrap-anywhere">
          {name}
          {note ? <span className="text-muted-foreground"> {note}</span> : null}
        </span>
        {service.level === 'before' ? (
          <span className="text-xs text-muted-foreground">{levelWords('before', t)}</span>
        ) : null}
        <div className={stacked ? 'w-full pl-9' : undefined}>
          <LevelControl bot={bot} service={service} change={change} />
        </div>
      </div>
      {used ? (
        <div className="flex flex-wrap items-baseline gap-x-2 pt-1 pl-9 text-xs text-muted-foreground">
          {service.tools ? (
            <>
              <span>
                {service.level === 'read' && !service.tools.some(({ kind }) => kind === 'look')
                  ? t(
                      'services.tools.noneLooks',
                      'As far as Bloom knows none of its tools only looks things up, so it can do nothing yet.'
                    )
                  : `${toolCounts(service.tools, t)}.`}
              </span>
              <Button
                variant="link"
                size="inlineText"
                className="text-xs"
                aria-expanded={open}
                aria-controls={listId}
                onClick={() => setOpen(!open)}
              >
                {open
                  ? t('services.tools.hide', 'Hide the tools')
                  : t('services.tools.choose', 'Choose per tool')}
              </Button>
            </>
          ) : (
            <span>
              {t('services.tools.unknown', 'Its tools show here once {{bot}} has used it.', {
                bot: bot.name
              })}
            </span>
          )}
          {service.signIn ? (
            <Button
              variant="link"
              size="inlineText"
              className="text-xs"
              onClick={() => openBotSettings(bot, 'tools')}
            >
              {t('services.signIn', 'It still has to sign in')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {open && used && service.tools ? (
        <div id={listId} className="mt-1.5 pl-9">
          <ul className="divide-y divide-border border-y border-border">
            {[...service.tools]
              .sort((a, b) => Number(Boolean(b.off)) - Number(Boolean(a.off)))
              .map((tool) => (
                <ToolRow key={tool.name} {...{ bot, service, tool, change }} />
              ))}
          </ul>
          {off.length > 0 ? (
            <div className="flex items-center gap-2 pt-2">
              <Button
                size="toolbar"
                variant="outline"
                onClick={() =>
                  void change(bot, {
                    do: 'looked',
                    service: service.key,
                    tools: off.map(({ name: tool, off: now }) => ({
                      name: tool,
                      seen: now?.seen ?? ''
                    }))
                  }).catch(failed)
                }
              >
                {t('services.changed.accept', 'I looked, put them on')}
              </Button>
              <span className="text-xs text-muted-foreground">
                {t('services.changed.off', 'Off until you do. The others go on.')}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
