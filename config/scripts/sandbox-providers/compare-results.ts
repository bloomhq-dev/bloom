// Puts the result files of first-real-test.ts side by side:
//   bun <this file> boxd=<result.txt> InstaBox=<result.txt>
import { readFile } from 'node:fs/promises'

const ROWS = [
  ['check the key', 'Check the key'],
  ['PREPARE the project, once', 'Prepare the project, once'],
  ['NEW machine, ready for SSH', 'New machine, ready for SSH'],
  ['first command over SSH', 'First command'],
  ['next command over SSH', 'Next command'],
  ['sleep', 'Sleep'],
  ['wake, ready for SSH', 'Wake, ready for SSH'],
  ['first command after waking', 'First command after waking'],
  ['look for unsaved work, delete', 'Look for unsaved work, delete']
] as const

type Column = { name: string; cells: Map<string, string> }

async function readColumn(argument: string): Promise<Column | null> {
  const split = argument.indexOf('=')
  const text = await readFile(argument.slice(split + 1), 'utf8').catch(() => '')
  const times = new Map<string, number[]>()
  for (const line of text.split('\n')) {
    const match = /^\s*(\d+) ms\s+(.+?)\s*$/.exec(line)
    if (match?.[1] && match[2]) {
      times.set(match[2], [...(times.get(match[2]) ?? []), Number(match[1])])
    }
  }
  if (times.size === 0) {
    return null
  }
  const cells = new Map<string, string>()
  for (const [label, all] of times) {
    cells.set(label, `${all.map((ms) => (ms / 1000).toFixed(1)).join(' / ')} s`)
  }
  const find = (pattern: RegExp): string => pattern.exec(text)?.[1] ?? '-'
  cells.set('kept', find(/a program went on after the sleep: (\w+)/))
  cells.set('cost', find(/^Cost at most: (\S+)/m))
  cells.set('left', find(/^Left at [^:]+: (nothing|\d+ machines|.+?)(?: \(|\. Delete|$)/m))
  cells.set('end', /^The test finished/m.test(text) ? 'yes' : 'no')
  return { name: argument.slice(0, split), cells }
}

const columns = (await Promise.all(process.argv.slice(2).map(readColumn))).filter(
  (column) => column !== null
)
if (columns.length < 2) {
  console.log('The table with both providers comes when both tests have run.')
  process.exit(0)
}
const rows = [
  ['', ...columns.map((column) => column.name)],
  ...[
    ...ROWS,
    ['kept', 'Programs go on after sleep'],
    ['cost', 'Cost of the test, at most'],
    ['left', 'Left there'],
    ['end', 'Test finished']
  ].map(([label = '', title = '']) => [
    title,
    ...columns.map((column) => column.cells.get(label) ?? '-')
  ])
]
const widths = (rows[0] ?? []).map((_cell, index) =>
  Math.max(...rows.map((row) => (row[index] ?? '').length))
)
console.log('\nSide by side (first / second machine):')
for (const row of rows) {
  console.log(`  ${row.map((cell, index) => cell.padEnd(widths[index] ?? 0)).join('  ')}`)
}
