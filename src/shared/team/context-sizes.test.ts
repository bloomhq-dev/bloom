import { expect, it } from 'vitest'
import {
  claudeContextSettings,
  claudeTerminalContextSize,
  codexContextWindow,
  contextSizeOf,
  withContextSize
} from './context-sizes'

const sizes = (context: Record<string, number> | undefined, picked?: string) =>
  Object.fromEntries(
    Object.entries(claudeContextSettings({ teamRoles: { context } }, picked).modelSettings).map(
      ([model, { autoCompactWindow }]) => [model, autoCompactWindow]
    )
  )

it('gives Claude 400k for its 1M models, and the size the person chose', () => {
  expect(sizes(undefined)).toMatchObject({
    'claude-opus-5-6': 400_000,
    'claude-sonnet-5-6': 400_000
  })
  expect(sizes({ 'claude-opus-5-6': 200_000 })).toMatchObject({
    'claude-opus-5-6': 200_000,
    'claude-sonnet-5-6': 400_000
  })
  expect(sizes(undefined, 'claude-opus-4-6')).not.toHaveProperty('claude-opus-4-6')
})

it('gives a 1M model picked by hand its 1M, also over a size chosen on Team', () => {
  for (const picked of ['claude-opus-5-6[1m]', 'opus[1m]']) {
    const given = sizes({ 'claude-opus-5-6': 200_000 }, picked)
    expect(given).toMatchObject({ 'claude-opus-5-6': 1_000_000, 'claude-sonnet-5-6': 400_000 })
    expect(claudeTerminalContextSize({ teamRoles: {} }, picked)).toBe(1_000_000)
  }
})

it('tells Codex nothing until the person chooses, and never more than the model has', () => {
  expect(codexContextWindow({}, 'gpt-6.2-sol')).toBeNull()
  expect(
    codexContextWindow({ teamRoles: { context: { 'gpt-6.2-sol': 200_000 } } }, 'gpt-6.2-sol')
  ).toBe(200_000)
  expect(contextSizeOf({ 'gpt-6.2-sol': 1_000_000 }, 'codex', 'gpt-6.2-sol')).toBeNull()
  expect(contextSizeOf({ 'claude-opus-5-6': 5 }, 'claude', 'claude-opus-5-6')).toBe(400_000)
})

it('keeps no choice that is what the model has by itself', () => {
  const chosen = withContextSize(undefined, 'claude', 'claude-opus-5-6', 1_000_000)
  expect(chosen).toEqual({ 'claude-opus-5-6': 1_000_000 })
  expect(withContextSize(chosen, 'claude', 'claude-opus-5-6', 400_000)).toBeUndefined()
})

it('gives one chat the size chosen there, over the Team page and a model picked by hand', () => {
  const settings = {
    teamRoles: { context: { 'claude-opus-5-6': 200_000, 'gpt-6.2-sol': 200_000 } },
    chatContext: { 'claude-opus-5-6': 400_000, 'gpt-6.2-sol': null }
  }
  for (const picked of ['claude-opus-5-6', 'claude-opus-5-6[1m]']) {
    const { modelSettings } = claudeContextSettings(settings, picked)
    expect(modelSettings['claude-opus-5-6']).toEqual({ autoCompactWindow: 400_000 })
    expect(modelSettings['claude-sonnet-5-6']).toEqual({ autoCompactWindow: 400_000 })
  }
  expect(codexContextWindow(settings, 'gpt-6.2-sol')).toBeNull()
  expect(codexContextWindow({ teamRoles: settings.teamRoles }, 'gpt-6.2-sol')).toBe(200_000)
})
