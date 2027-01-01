import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '#shared/cli/cli-argument-boundary'

export const USAGE_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['usage'],
    summary: 'Show or switch whether the Stats & usage page keeps track of tokens',
    rootHelp: { section: 'Accounts' },
    usage: 'orca usage [--track <on|off>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'track'],
    notes: [
      'The same switch as "Keep track of tokens" in Settings, Stats & usage. It is the choice of the person: use --track only when they ask for it.',
      'Each computer has its own switch; --environment <name> reaches a server.',
      'On reads the logs the agents keep on that computer: when, which model, which folder and how many tokens, never what was said. Off keeps what was counted.'
    ],
    examples: ['orca usage', 'orca usage --track on', 'orca usage --track on --environment server']
  }
]
