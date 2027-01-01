// The stand-in agent reports as a worker does, with the IDs from the message it was given.
const { execFileSync } = require('node:child_process')
const { readFileSync } = require('node:fs')

const text = readFileSync(process.env.AGENT_INPUTS ?? '/data/home/agent-inputs.jsonl', 'utf8')
const last = (pattern) => [...text.matchAll(pattern)].at(-1)?.[1]
const from = last(/--from ([\w:-]+)/g)
const task = last(/(task_\w+)/g)
const dispatch = last(/(ctx_\w+)/g)
// An unpackaged Bloom says orca-dev, which the server on the machine does not have.
const cli = process.env.ORCA_CLI_COMMAND ?? 'orca'
const args = ['orchestration', 'send', '--type', 'worker_done', '--subject', 'The part is done']
args.push('--body', 'I wrote the part. It is in one commit. Nothing else changed.')
args.push('--task-id', task, '--dispatch-id', dispatch, '--outcome', 'succeeded')
if (from) {
  args.push('--from', from)
}
process.stdout.write(execFileSync(cli, args, { encoding: 'utf8' }))
