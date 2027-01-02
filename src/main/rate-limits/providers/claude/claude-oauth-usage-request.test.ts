import { expect, it, onTestFinished } from 'vitest'
import { setRateLimitHttpClient } from '../../rate-limit-http-client'
import { fetchClaudeOAuthUsage } from './claude-oauth-usage-request'

// Account switching reads `fableWeekly`, so that one must stay apart from the other models.
it('reads the limit of every single model under the name that comes with it', async () => {
  const resets_at = '2027-01-05T05:00:00Z'
  const scoped = (display_name: string | undefined, percent: number | undefined) => ({
    kind: 'weekly_scoped',
    percent,
    resets_at,
    scope: { model: { display_name } }
  })
  setRateLimitHttpClient({
    proxySession: () => null,
    fetch: async () =>
      Response.json({
        seven_day: { utilization: 64, resets_at },
        limits: [
          { kind: 'weekly_all', percent: 64, resets_at },
          scoped('Another Model', 12),
          scoped('Fable', 31),
          scoped(undefined, 50),
          scoped('No number', undefined)
        ]
      })
  })
  onTestFinished(() => setRateLimitHttpClient(undefined))

  const { weekly, fableWeekly, modelWeeklies } = await fetchClaudeOAuthUsage('made-up')

  const resetsAt = Date.parse(resets_at)
  expect(weekly).toMatchObject({ usedPercent: 64, resetsAt })
  expect(fableWeekly).toMatchObject({ modelName: 'Fable', usedPercent: 31, resetsAt })
  expect(modelWeeklies).toHaveLength(1)
  expect(modelWeeklies?.[0]).toMatchObject({
    modelName: 'Another Model',
    usedPercent: 12,
    windowMinutes: 10_080,
    resetsAt
  })
})
