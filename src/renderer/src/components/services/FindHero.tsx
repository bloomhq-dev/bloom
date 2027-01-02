import './find-arcs.css'
import type { CSSProperties } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import flowerDark from '../../../../../blood/mac/icon-source/flower-dark.svg'
import flowerLight from '../../../../../blood/mac/icon-source/flower-light.svg'
import { FindSign } from './FindSign'
import type { FindItem } from './find-items'

/** Degrees from straight up, outward from the middle, so what is connected stands nearest to it. */
const ARCS = [
  { r: 'var(--find-near)', first: 0, angles: [-15, 15, -40, 40, -63, 63] },
  { r: 'var(--find-far)', first: 6, angles: [-10, 10, -32, 32, -53, 53, -73, 73] }
] as const
const FLOWER = 'h-10.5 w-13.5 [object-view-box:inset(24.9%_17.8%_24.9%_17.8%)]'

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: custom properties are valid style keys.
const vars = (values: Record<`--${string}`, string>): CSSProperties => values as CSSProperties

/** Bloom's flower under two arcs of signs. The signs only decorate: each has its tile below. */
export function FindHero({ items }: { items: readonly FindItem[] }): React.JSX.Element {
  const t = useTranslate()
  const services = items.filter((item) => item.kind === 'service' && item.id !== 'address')
  const connected = services.filter((item) => item.connected).length
  const shown = [
    ...services.filter((item) => item.connected),
    ...services.filter((item) => !item.connected)
  ]
  return (
    <div data-find-arcs className="relative flex flex-col justify-end overflow-hidden">
      <div aria-hidden>
        {ARCS.toReversed().map(({ r }) => (
          <div key={r} data-find-arc style={vars({ '--find-r': r })} />
        ))}
        {ARCS.flatMap(({ r, first, angles }) =>
          angles.map((angle, index) => {
            const item = shown[first + index]
            return item ? (
              <span
                key={`${r} ${angle}`}
                data-find-sign
                className="rounded-lg bg-background shadow-sm"
                style={vars({ '--find-r': r, '--find-angle': `${angle}deg` })}
              >
                <FindSign item={item} size="catalog" />
              </span>
            ) : null
          })
        )}
      </div>
      <div className="relative flex flex-col items-center px-4 pt-5 pb-5 text-center">
        <img src={flowerLight} alt="" className={`${FLOWER} dark:hidden`} />
        <img src={flowerDark} alt="" className={`${FLOWER} hidden dark:block`} />
        <h2 className="mt-2.5 text-2xl leading-tight font-black text-balance [font-family:var(--studio-serif)]">
          {t('services.find.question', 'What may your bots use?')}
        </h2>
        <p className="mt-1 text-[13px] text-muted-foreground tabular-nums">
          {t('services.find.counts', '{{connected}} connected, {{more}} more to choose from', {
            connected,
            more: services.length - connected
          })}
        </p>
      </div>
    </div>
  )
}
