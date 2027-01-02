import { expect, it } from 'vitest'
import { agentModel } from '../../agent-status/presentation/agent-model-words'
import { byAgentAndModel, orderBusyWorkers, quietSince, sumOfAll } from './busy-workers'

it('names a model and its provider only as far as the agent tells them', () => {
  const told = (agent: string, id: string): (string | boolean | undefined)[] => {
    const words = agentModel(agent, id)
    return [words?.model, words?.provider?.name, words?.providerNotKnown]
  }
  expect(told('claude', 'claude-opus-5-6[1m]')).toEqual(['Opus 5.6', undefined, false])
  expect(told('opencode', 'routerplus/deepseek-v4.1')).toEqual([
    'DeepSeek V4.1',
    'RouterPlus',
    false
  ])
  expect(told('opencode', 'opencode-go/deepseek-v4.1')[1]).toBe('OpenCode Go')
  expect(told('opencode', 'openrouter/deepseek/deepseek-v4.1:free')).toEqual([
    'DeepSeek V4.1',
    'OpenRouter',
    false
  ])
  expect(told('opencode', 'deepseek-v4.1')).toEqual(['DeepSeek V4.1', undefined, true])
  expect(agentModel('claude', 'default')).toBeNull()
  expect(agentModel('opencode', undefined)).toBeNull()
})

it('puts the bot itself first and then the newest job', () => {
  const worker = (key: string, since: number, isOwn = false) => ({ key, since, isOwn })
  const workers = [worker('old', 1), worker('own', 0, true), worker('new', 9), worker('also', 9)]
  expect(orderBusyWorkers(workers).map(({ key }) => key)).toEqual(['own', 'also', 'new', 'old'])
})

it('adds up tokens only within one agent and model, and only when each is known', () => {
  const groups = byAgentAndModel([
    { agent: 'claude', model: 'a' },
    { agent: 'codex', model: 'a' },
    { agent: 'claude', model: 'a' }
  ])
  expect(groups.map(({ workers }) => workers.length)).toEqual([2, 1])
  expect(sumOfAll([3, 4])).toBe(7)
  expect(sumOfAll([3, undefined])).toBeNull()
  expect(sumOfAll([])).toBeNull()
})

it('calls a worker quiet after twenty minutes without a word', () => {
  const minute = 60_000
  expect(quietSince(0, 19 * minute)).toBeNull()
  expect(quietSince(5, 5 + 20 * minute)).toBe(5)
  expect(quietSince(undefined, 99 * minute)).toBeNull()
})
