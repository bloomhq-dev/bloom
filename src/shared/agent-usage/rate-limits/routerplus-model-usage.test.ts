import { describe, expect, it } from 'vitest'
import { routerPlusModelUsage } from './routerplus-model-usage'

const row = (key: string, totalTokens: number) => ({
  key,
  label: key,
  sessions: 1,
  events: 3,
  inputTokens: totalTokens - 10,
  cachedInputTokens: 40,
  outputTokens: 10,
  reasoningOutputTokens: 4,
  totalTokens,
  estimatedCostUsd: 0
})
const snapshot = (scanState: object) => ({
  scanState: { enabled: true, lastScanCompletedAt: 1000, ...scanState },
  modelBreakdown: [
    row('routerplus/maker/some-model', 100),
    row('opencode-go/some-model', 200),
    row('opencode/some-model-free', 300),
    row('some-model', 400)
  ]
})

// Guards against counting twice: three providers can serve a model of the same name.
describe('routerPlusModelUsage', () => {
  it('leaves OpenCode Go and OpenCode free out, and gives no cost', () => {
    const usage = routerPlusModelUsage(snapshot({}), ['routerplus'])
    expect(usage).toEqual({
      state: 'ok',
      days: 30,
      readAt: 1000,
      models: [
        {
          providerId: 'routerplus',
          model: 'maker/some-model',
          requests: 3,
          inputTokens: 50,
          cachedInputTokens: 40,
          outputTokens: 10,
          reasoningTokens: 4,
          totalTokens: 100
        }
      ]
    })
    expect(routerPlusModelUsage(snapshot({}), null)).toEqual(usage)
    expect(routerPlusModelUsage(snapshot({}), ['other'])).toMatchObject({ models: [] })
  })

  it('tells off, not read yet and an unknown answer apart from nothing used', () => {
    expect(routerPlusModelUsage(snapshot({ enabled: false }), null).state).toBe('tracking-off')
    expect(routerPlusModelUsage(snapshot({ lastScanCompletedAt: null }), null).state).toBe(
      'not-read'
    )
    expect(routerPlusModelUsage({ error: 'x' }, null).state).toBe('not-read')
  })
})
