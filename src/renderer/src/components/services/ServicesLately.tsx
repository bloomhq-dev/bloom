// What the bots did with their services lately, as the gate saw it.
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { keyOfBot, type BotServicesRead } from './services-reads'
import { lateWords } from './services-words'

const MAX_LATELY = 8

export function ServicesLately({
  reads
}: {
  reads: readonly BotServicesRead[]
}): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' })
  const uses = reads
    .flatMap(({ bot, view }) => (view?.lately ?? []).map((use) => ({ bot, use })))
    .sort((a, b) => b.use.at - a.use.at)
    .slice(0, MAX_LATELY)
  return uses.length === 0 ? null : (
    <section className="pt-5">
      <h2 className="text-[13px] font-medium text-muted-foreground">
        {t('services.lately.title', 'Lately')}
      </h2>
      <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
        {uses.map(({ bot, use }) => (
          <li
            key={`${keyOfBot(bot)} ${use.at} ${use.tool} ${use.what}`}
            className="flex items-baseline gap-3 px-3.5 py-2 text-[13px]"
          >
            <span className="min-w-0 flex-1 wrap-anywhere">
              <span className="font-medium">{bot.name}</span> {lateWords(use, t)}
            </span>
            <time className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {time.format(use.at)}
            </time>
          </li>
        ))}
      </ul>
    </section>
  )
}
