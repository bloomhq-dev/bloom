import { useState } from 'react'
import { useElementSize } from '@/hooks/use-element-size'
import { forecastLimit } from '#shared/agent-usage/forecast/limit-forecast'
import type { UsagePagePeriod } from '#shared/usage-book/usage-page'
import { formatTokens } from '../stats/usage-formatters'
import { forecastWords } from '../status-bar/usage/limits/forecast-words'
import { formatUsageTime } from '../status-bar/usage/limits/usage-limits'
import { meterLine, type UsageChartBar, type UsageMeterPoint } from './usage-chart-data'
import type { UsageSubject } from './usage-page-model'
import { dayWords, percentWords, subjectName, type UsageWording } from './usage-words'

const HEIGHT = 190
const LEFT = 48
const RIGHT = 18
const TOP = 22
const BOTTOM = 24
const DAY_MS = 24 * 3_600_000
const LABEL_CLASS = 'fill-muted-foreground text-[11px]'
// The card's colour around the letters keeps them readable over a line.
const STRONG_CLASS =
  'fill-foreground stroke-card text-xs font-semibold [paint-order:stroke] [stroke-linejoin:round] [stroke-width:4px]'

type Tip = { x: number; y: number; title: string; text: string }

const yOf = (share: number): number => TOP + (1 - share) * (HEIGHT - TOP - BOTTOM)

function ChartTip({ tip, width }: { tip: Tip; width: number }): React.JSX.Element {
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 w-max max-w-56 -translate-x-1/2 -translate-y-full rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md"
      style={{ left: Math.min(Math.max(tip.x, 84), width - 84), top: tip.y - 10 }}
    >
      <div className="font-semibold tabular-nums">{tip.title}</div>
      <div className="text-muted-foreground tabular-nums">{tip.text}</div>
    </div>
  )
}

function Grid({
  width,
  marks
}: {
  width: number
  marks: readonly { share: number; label: string }[]
}): React.JSX.Element {
  return (
    <>
      {marks.map(({ share, label }) => (
        <g key={share}>
          <line
            x1={LEFT}
            x2={width - RIGHT}
            y1={yOf(share)}
            y2={yOf(share)}
            className="stroke-border"
          />
          <text x={LEFT - 8} y={yOf(share) + 4} textAnchor="end" className={LABEL_CLASS}>
            {label}
          </text>
        </g>
      ))}
    </>
  )
}

/** The days or hours under the meter, as many as have room. */
function timeMarks(
  start: number,
  end: number,
  width: number,
  words: UsageWording
): { at: number; label: string }[] {
  const { locale } = words
  const days = (end - start) / DAY_MS
  if (days <= 1) {
    return [start, (start + end) / 2, end].map((at) => ({ at, label: formatUsageTime(at, words) }))
  }
  const step = Math.max(1, Math.ceil((days * 46) / width))
  const marks: { at: number; label: string }[] = []
  const day = new Date(start)
  day.setHours(12, 0, 0, 0)
  for (; day.getTime() < end; day.setDate(day.getDate() + step)) {
    if (day.getTime() > start) {
      marks.push({
        at: day.getTime(),
        label: dayWords(
          day.getTime(),
          locale,
          days < 10 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }
        )
      })
    }
  }
  return marks
}

function MeterChart({
  subject,
  line,
  width,
  words
}: {
  subject: UsageSubject
  line: { start: number; end: number; points: UsageMeterPoint[] }
  width: number
  words: UsageWording
}): React.JSX.Element {
  const { t, locale, now } = words
  const [tip, setTip] = useState<Tip | null>(null)
  const window = subject.limit!.window
  const forecast = forecastLimit(window, now)
  const x = (at: number): number =>
    LEFT + ((at - line.start) / (line.end - line.start)) * (width - LEFT - RIGHT)
  const y = (percent: number): number => yOf(Math.min(percent, 100) / 100)
  const last = line.points.at(-1)!
  const path = line.points
    .map(
      ({ at, percent }, index) => `${index ? 'L' : 'M'}${x(at).toFixed(1)} ${y(percent).toFixed(1)}`
    )
    .join('')
  const goal = forecast && {
    at: forecast.kind === 'used-up' ? forecast.at : line.end,
    percent: forecast.kind === 'lasts' ? forecast.percentAtReset : 100
  }
  const goalText =
    forecast?.kind === 'lasts'
      ? t('usagePage.chart.atReset', 'about {{percent}}%', { percent: forecast.percentAtReset })
      : forecast && forecastWords(forecast, words, window.windowMinutes, t)
  const nowText = t('usagePage.chart.now', 'now {{percent}}', {
    percent: percentWords(last.percent, locale)
  })
  // The word at the end keeps clear of the edge, of "now" and of the line over it.
  const goalX = goal ? Math.min(x(goal.at), width - RIGHT) : 0
  const goalBelow = goal !== null && goal.percent > 78
  const labelsMeet =
    forecast?.kind === 'used-up' && goalX - 8 * (goalText?.length ?? 0) < LEFT + 130
  const showTip = (clientX: number, left: number): void => {
    const at =
      line.start + ((clientX - left - LEFT) / (width - LEFT - RIGHT)) * (line.end - line.start)
    const point = line.points.findLast((each) => each.at <= at) ?? line.points[0]
    const shown = at >= last.at ? last : point
    setTip({
      x: x(shown.at),
      y: y(shown.percent),
      title: percentWords(shown.percent, locale),
      text: formatUsageTime(shown.at, words)
    })
  }
  return (
    <div className="relative">
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={[
          t('usagePage.chart.meterLabel', '{{name}}: {{percent}} of the limit used.', {
            name: subjectName(subject, t),
            percent: percentWords(last.percent, locale)
          }),
          goalText &&
            t('usagePage.chart.paceLabel', 'At this pace: {{words}}.', { words: goalText })
        ]
          .filter(Boolean)
          .join(' ')}
        onPointerMove={(event) =>
          showTip(event.clientX, event.currentTarget.getBoundingClientRect().left)
        }
        onPointerLeave={() => setTip(null)}
      >
        <Grid
          width={width}
          marks={[
            { share: 0, label: '0%' },
            { share: 0.5, label: '50%' },
            { share: 1, label: '100%' }
          ]}
        />
        <line
          x1={LEFT}
          x2={width - RIGHT}
          y1={y(100)}
          y2={y(100)}
          strokeDasharray="6 4"
          className="stroke-muted-foreground"
        />
        {labelsMeet ? null : (
          <text x={LEFT} y={y(100) - 8} className={LABEL_CLASS}>
            {t('usagePage.chart.whole', 'The whole limit')}
          </text>
        )}
        {timeMarks(line.start, line.end, width - LEFT - RIGHT, words).map(({ at, label }) => (
          <text
            key={at}
            x={Math.min(Math.max(x(at), LEFT + 14), width - RIGHT - 12)}
            y={HEIGHT - 6}
            textAnchor="middle"
            className={LABEL_CLASS}
          >
            {label}
          </text>
        ))}
        <path
          d={`${path}L${x(last.at)} ${y(0)}L${x(line.start)} ${y(0)}Z`}
          className="fill-primary opacity-10"
        />
        {goal ? (
          <path
            d={`M${x(last.at)} ${y(last.percent)}L${x(goal.at)} ${y(goal.percent)}`}
            strokeWidth={2}
            strokeDasharray="2 5"
            strokeLinecap="round"
            fill="none"
            className="stroke-primary"
          />
        ) : null}
        <path
          d={path}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="none"
          className="stroke-primary"
        />
        <circle
          cx={x(last.at)}
          cy={y(last.percent)}
          r={5}
          strokeWidth={2}
          className="fill-primary stroke-card"
        />
        <text
          x={x(last.at) + (x(last.at) < LEFT + 70 ? 10 : -10)}
          y={y(last.percent) + (x(last.at) < LEFT + 70 ? 14 : -8)}
          textAnchor={x(last.at) < LEFT + 70 ? 'start' : 'end'}
          className={STRONG_CLASS}
        >
          {nowText}
        </text>
        {goal ? (
          <>
            <circle
              cx={x(goal.at)}
              cy={y(goal.percent)}
              r={4.5}
              strokeWidth={2}
              className="fill-card stroke-primary"
            />
            <text
              x={goalBelow ? goalX - 4 : goalX - 8}
              y={y(goal.percent) + (forecast?.kind === 'used-up' ? -10 : goalBelow ? 26 : -10)}
              textAnchor="end"
              className={STRONG_CLASS}
            >
              {goalText}
            </text>
          </>
        ) : null}
        {tip ? (
          <line x1={tip.x} x2={tip.x} y1={tip.y} y2={y(0)} className="stroke-muted-foreground" />
        ) : null}
      </svg>
      {tip ? <ChartTip tip={tip} width={width} /> : null}
    </div>
  )
}

/** A round number at or over the highest bar. */
function roundTop(value: number): number {
  const size = 10 ** Math.floor(Math.log10(Math.max(value, 1)))
  return [1, 2, 4, 5, 10].map((step) => step * size).find((top) => top >= value) ?? value
}

function BarChart({
  subject,
  bars,
  weekly,
  asPercent,
  width,
  words
}: {
  subject: UsageSubject
  bars: readonly UsageChartBar[]
  weekly: boolean
  asPercent: boolean
  width: number
  words: UsageWording
}): React.JSX.Element {
  const { t, locale } = words
  const [active, setActive] = useState<number | null>(null)
  const valueOf = (bar: UsageChartBar): number => (asPercent ? (bar.percent ?? 0) : bar.total)
  const text = (value: number): string =>
    asPercent ? percentWords(value, locale) : formatTokens(value, locale)
  const top = weekly && asPercent ? 100 : roundTop(Math.max(...bars.map(valueOf)))
  const step = (width - LEFT - RIGHT) / bars.length
  const thick = Math.min(24, step - 2)
  const every = Math.ceil(52 / step)
  const nameOf = (bar: UsageChartBar): string =>
    weekly
      ? t('usagePage.chart.weekOf', '{{from}} to {{to}}', {
          from: dayWords(bar.from, locale),
          to: dayWords(bar.to, locale)
        })
      : dayWords(bar.from, locale, { weekday: 'short', day: 'numeric', month: 'short' })
  const wordsOf = (bar: UsageChartBar): string =>
    asPercent && bar.percent === null
      ? t('usagePage.notKnown', 'not known')
      : asPercent && !bar.read
        ? t('usagePage.chart.about', 'about {{value}}', { value: text(valueOf(bar)) })
        : text(valueOf(bar))
  const shown = active === null ? null : bars[active]
  const last = bars.at(-1)
  const nearTop = Math.max(...bars.slice(-Math.ceil(84 / step)).map(valueOf))
  return (
    <div className="relative">
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={
          weekly
            ? t('usagePage.chart.perWeek', '{{name}} per week', { name: subjectName(subject, t) })
            : t('usagePage.chart.perDay', '{{name}} per day', { name: subjectName(subject, t) })
        }
        onPointerMove={(event) => {
          const at = event.clientX - event.currentTarget.getBoundingClientRect().left - LEFT
          const index = Math.floor(at / step)
          setActive(index >= 0 && index < bars.length ? index : null)
        }}
        onPointerLeave={() => setActive(null)}
      >
        <Grid
          width={width}
          marks={[0, 0.5, 1].map((share) => ({
            share,
            label: asPercent
              ? `${(top * share).toLocaleString(locale)}%`
              : text(top * share).replace(/[.,]0(?=\D)/, '')
          }))}
        />
        {bars.map((bar, index) => {
          const left = LEFT + index * step + (step - thick) / 2
          const height = (valueOf(bar) / top) * (yOf(0) - yOf(1))
          const round = Math.min(4, thick / 2, height)
          return (
            <g key={bar.from}>
              {height > 0 ? (
                <path
                  d={`M${left} ${yOf(0)}v${round - height}q0 ${-round} ${round} ${-round}h${thick - 2 * round}q${round} 0 ${round} ${round}V${yOf(0)}Z`}
                  className={
                    active === null || active === index ? 'fill-primary' : 'fill-primary/50'
                  }
                />
              ) : null}
              {(bars.length - 1 - index) % every === 0 ? (
                <text
                  x={index === bars.length - 1 ? width - RIGHT : left + thick / 2}
                  y={HEIGHT - 6}
                  textAnchor={index === bars.length - 1 ? 'end' : 'middle'}
                  className={LABEL_CLASS}
                >
                  {dayWords(bar.from, locale)}
                </text>
              ) : null}
            </g>
          )
        })}
        {last && valueOf(last) > 0 && active === null ? (
          <text
            x={width - RIGHT}
            y={yOf(nearTop / top) - 7}
            textAnchor="end"
            className={STRONG_CLASS}
          >
            {weekly
              ? t('usagePage.chart.soFar', '{{value}} so far', { value: wordsOf(last) })
              : t('usagePage.chart.today', '{{value}} today', { value: wordsOf(last) })}
          </text>
        ) : null}
      </svg>
      {shown && active !== null ? (
        <ChartTip
          width={width}
          tip={{
            x: LEFT + (active + 0.5) * step,
            y: yOf(valueOf(shown) / top),
            title: wordsOf(shown),
            text: [
              nameOf(shown),
              asPercent && shown.total > 0
                ? t('usagePage.chart.tokens', '{{number}} tokens', {
                    number: formatTokens(shown.total, locale)
                  })
                : null
            ]
              .filter(Boolean)
              .join(' · ')
          }}
        />
      ) : null}
    </div>
  )
}

/** The meter of the running week or month; else a bar for each day or week. */
export function UsageChart({
  subject,
  bars,
  period,
  words
}: {
  subject: UsageSubject
  bars: readonly UsageChartBar[]
  period: UsagePagePeriod
  words: UsageWording
}): React.JSX.Element {
  const { ref, size } = useElementSize<HTMLDivElement>()
  const line = period === 'now' ? meterLine(subject, words.now) : null
  const asPercent = bars.some((bar) => bar.percent !== null && bar.percent > 0)
  return (
    <div ref={ref} style={{ minHeight: HEIGHT }}>
      {size === null ? null : line ? (
        <MeterChart subject={subject} line={line} width={size.width} words={words} />
      ) : bars.some((bar) => bar.total > 0 || (bar.percent ?? 0) > 0) ? (
        <BarChart
          subject={subject}
          bars={bars}
          weekly={period === 'quarter'}
          asPercent={asPercent}
          width={size.width}
          words={words}
        />
      ) : (
        <p
          className="flex items-center justify-center text-[13px] text-muted-foreground"
          style={{ height: HEIGHT }}
        >
          {words.t('usagePage.chart.nothing', 'Nothing used in this time, as far as Bloom knows.')}
        </p>
      )}
    </div>
  )
}
