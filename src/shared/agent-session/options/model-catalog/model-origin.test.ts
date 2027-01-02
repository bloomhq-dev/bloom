import { describe, expect, it } from 'vitest'
import { managedChoice, modelOrigin } from './model-origin'

const RELACE_1214 = 'relace/deepseek-ai/DeepSeek-V4.1-Flash-1214'

describe('who ran a model', () => {
  it.each([
    [RELACE_1214, 'Relace', 'deepseek-ai/DeepSeek-V4.1-Flash-1214'],
    ['routerplus/deepseek-v4.1-flash-1214', 'RouterPlus', 'deepseek-v4.1-flash-1214'],
    ['opencode-go/deepseek-v4.1-flash', 'OpenCode Go', 'deepseek-v4.1-flash'],
    ['vercel/deepseek/deepseek-v4.1-flash', 'Vercel AI Gateway', 'deepseek/deepseek-v4.1-flash'],
    ['myhost/llama', 'Myhost', 'llama']
  ])('reads %s', (saved, provider, model) => {
    const origin = modelOrigin('opencode', saved)
    expect([origin.provider?.name, origin.model]).toEqual([provider, model])
  })

  it('never guesses a provider for an old record without one', () => {
    for (const saved of ['deepseek-v4.1-flash-1214', 'DeepSeek-V4.1-Flash-1214', '', null]) {
      expect(modelOrigin('opencode', saved).provider).toBeNull()
    }
    expect(modelOrigin('claude', 'anthropic/claude-opus-5-6').provider).toBeNull()
  })
})

describe('what Bloom may start', () => {
  it('runs one model at Relace and refuses every other, in any spelling', () => {
    expect(managedChoice('opencode', RELACE_1214).kind).toBe('allowed')
    expect(managedChoice('opencode2', RELACE_1214).kind).toBe('allowed')
    for (const other of [
      'relace/deepseek-ai/DeepSeek-V4.1-Flash',
      'relace/moonshotai/kimi-k3.1-pro',
      'relace/z-ai/glm-5.3',
      'relace/deepseek-ai/deepseek-v4.1-flash-1214',
      'Relace/deepseek-ai/DeepSeek-V4.1-Flash-1214',
      'relace/',
      ' relace/z-ai/glm-5.3'
    ]) {
      expect([other, managedChoice('opencode', other).kind]).toEqual([other, 'refused'])
    }
  })

  it('leaves every choice from before these providers alone', () => {
    for (const saved of [
      'routerplus/deepseek-v4.1-flash',
      'opencode-go/deepseek-v4.1-flash',
      'vercel/deepseek/deepseek-v4.1-flash',
      'opencode/big-pickle',
      undefined
    ]) {
      expect(managedChoice('opencode', saved).kind).toBe('unmanaged')
    }
    expect(managedChoice('claude', 'claude-opus-5-6').kind).toBe('unmanaged')
  })
})
