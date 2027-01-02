import { expect, it } from 'vitest'
import { withAgentContextSize } from './spawn-agent-context-size'

const settings = {
  teamRoles: { context: { 'gpt-6.2-sol': 200_000, 'claude-sonnet-5-6': 200_000 } }
}
const claude = (command: string, env?: Record<string, string>) =>
  withAgentContextSize({ launchAgent: 'claude', command, env }, settings).env

it('gives a Claude terminal the size of the model it starts on, unless the person set one', () => {
  expect(claude('claude --model claude-sonnet-5-6')).toEqual({
    CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000'
  })
  expect(claude("claude --resume x '--model=sonnet'")).toBeDefined()
  expect(claude('claude')).toEqual({ CLAUDE_CODE_AUTO_COMPACT_WINDOW: '400000' })
  expect(claude('claude --autocompact 1m')).toBeUndefined()
  expect(claude("claude --model 'claude-opus-5-6[1m]'")).toEqual({
    CLAUDE_CODE_AUTO_COMPACT_WINDOW: '1000000'
  })
  const own = { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '900000' }
  expect(claude('claude', own)).toEqual(own)
})

it('puts the size right after a plain codex command, and leaves every other command as it is', () => {
  const command = (line: string) =>
    withAgentContextSize({ launchAgent: 'codex', command: line }, settings).command
  expect(command("codex -m gpt-6.2-sol 'do codex things'")).toBe(
    "codex -c model_context_window=200000 -m gpt-6.2-sol 'do codex things'"
  )
  expect(command('/opt/bin/codex resume id -m gpt-6.2-sol')).toBe(
    '/opt/bin/codex -c model_context_window=200000 resume id -m gpt-6.2-sol'
  )
  for (const same of [
    'codex -m gpt-6.1-terra',
    'my-codex-wrapper -m gpt-6.2-sol',
    'codex -m gpt-6.2-sol -c model_context_window=300000'
  ]) {
    expect(command(same)).toBe(same)
  }
})
