// A call that waits for the owner, with exactly what is sent. The same card on the page and in the chat.
import { useState } from 'react'
import { toast } from 'sonner'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import { botToolErrorMessage } from '@/components/bots/tools/bot-tools-client'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { BotServiceQuestion } from '#shared/bots/services/bot-services'
import { questionWords } from './services-words'

const SHORT_LINES = 6

function Field({ name, value }: { name: string; value: string }): React.JSX.Element {
  const t = useTranslate()
  const [whole, setWhole] = useState(false)
  const lines = value.split('\n')
  const isLong = lines.length > SHORT_LINES || value.length > 600
  const shown = whole || !isLong ? value : lines.slice(0, SHORT_LINES).join('\n').slice(0, 600)
  return (
    <div>
      {name ? <dt className="text-2xs text-muted-foreground wrap-anywhere">{name}</dt> : null}
      <dd className="text-xs whitespace-pre-wrap wrap-anywhere">
        {shown}
        {isLong && !whole ? (
          <>
            {'… '}
            <Button
              variant="link"
              size="inlineText"
              className="text-xs"
              onClick={() => setWhole(true)}
            >
              {t('services.question.showAll', 'Show all of it')}
            </Button>
          </>
        ) : null}
      </dd>
    </div>
  )
}

export function ServiceQuestionCard({
  botName,
  question,
  answer,
  className
}: {
  botName: string
  question: BotServiceQuestion
  answer: (answer: 'once' | 'session' | 'no') => Promise<void>
  className?: string
}): React.JSX.Element {
  const t = useTranslate()
  const [busy, setBusy] = useState(false)
  const say = (what: 'once' | 'session' | 'no') => (): void => {
    setBusy(true)
    void answer(what)
      .catch((error: unknown) => toast.error(botToolErrorMessage(error)))
      .finally(() => setBusy(false))
  }
  const title = questionWords(botName, question, t)
  return (
    <section
      aria-label={title}
      className={cn('flex flex-col gap-2.5 rounded-lg border border-border bg-card p-3', className)}
    >
      <div className="flex gap-2">
        <AgentQuestionIcon className="mt-0.5 size-4 shrink-0" />
        <div className="min-w-0">
          <h3 className="text-[13px] font-semibold wrap-anywhere">{title}</h3>
          <p className="text-xs text-muted-foreground wrap-anywhere">
            {question.toolTitle && question.toolTitle !== question.tool
              ? t('services.question.toolTitled', 'With its tool “{{title}}” ({{tool}})', {
                  title: question.toolTitle,
                  tool: question.tool
                })
              : t('services.question.tool', 'With its tool “{{tool}}”', { tool: question.tool })}
          </p>
        </div>
      </div>
      {question.fields.length > 0 ? (
        <dl className="scrollbar-sleek flex max-h-60 flex-col gap-1.5 overflow-y-auto rounded-md bg-muted px-3 py-2">
          {question.fields.map((field) => (
            <Field key={field.name} {...field} />
          ))}
        </dl>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button size="toolbar" disabled={busy} onClick={say('once')}>
          {t('services.question.once', 'Allow once')}
        </Button>
        {question.wider ? (
          <Button size="toolbar" variant="outline" disabled={busy} onClick={say('session')}>
            {t('services.question.session', 'Allow for this session')}
          </Button>
        ) : null}
        <Button size="toolbar" variant="outline" disabled={busy} onClick={say('no')}>
          {t('services.question.deny', 'Deny')}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {question.parked
          ? t(
              'services.question.parked',
              '{{bot}} went on without an answer. After a yes it can try this again within 15 minutes.',
              { bot: botName }
            )
          : t('services.question.exact', 'The text above is exactly what is sent.')}
      </p>
    </section>
  )
}
