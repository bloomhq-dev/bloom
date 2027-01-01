// Settings › Stats & usage, with made-up bots and numbers.
import { defineFixture } from '../../component-fixtures/component-fixture'
import type { UsagePagePeriod } from '#shared/usage-book/usage-page'
import type { UsageComputer } from './usage-page-model'
import { madeUpComputers, madeUpEmpty, madeUpFirstTime } from './usage-page-made-up.test-fixture'
import { UsagePageView } from './UsagePage'

const page = (
  computers: () => UsageComputer[],
  more: {
    period?: UsagePagePeriod
    width?: number
    interact?: (frame: HTMLElement) => void | Promise<void>
  } = {}
) =>
  defineFixture({
    width: more.width ?? 784,
    look: 'studio',
    interact: more.interact,
    store: {
      fetchStatsSummary: async () => undefined,
      statsSummary: {
        totalAgentsSpawned: 1284,
        totalPRsCreated: 63,
        totalAgentTimeMs: 1_912_000_000,
        firstEventAt: Date.now() - 190 * 86_400_000
      }
    },
    render: () => (
      <div className="bg-background p-8 text-foreground">
        <UsagePageView
          computers={computers()}
          setReading={async () => undefined}
          period={more.period ?? 'now'}
          setPeriod={() => undefined}
        />
      </div>
    )
  })

const click = (frame: HTMLElement, name: string): void =>
  [...frame.querySelectorAll('button')]
    .find((button) => button.textContent?.startsWith(name))
    ?.click()

const now = (): UsageComputer[] => madeUpComputers('now')

export const thisPeriod = page(now)
export const rowOpen = page(now, { interact: (frame) => click(frame, 'Poppy') })
export const inTokens = page(now, { interact: (frame) => click(frame, 'Tokens') })
export const asTable = page(now, { interact: (frame) => click(frame, 'Table') })
export const everyAgent = page(now, { interact: (frame) => click(frame, 'All agents') })
export const fourWeeks = page(() => madeUpComputers('month'), { period: 'month' })
export const threeMonths = page(() => madeUpComputers('quarter'), { period: 'quarter' })
export const narrow = page(now, { width: 400, interact: (frame) => click(frame, 'Poppy') })
export const serversThatCannotTell = page(() => [
  ...now(),
  { id: 'old', name: 'Build server', state: 'older', answer: null },
  { id: 'away', name: 'Travel laptop', state: 'away', answer: null }
])
export const firstTime = page(() => madeUpFirstTime(false))
export const filling = page(() => madeUpFirstTime(true))
export const empty = page(madeUpEmpty)
