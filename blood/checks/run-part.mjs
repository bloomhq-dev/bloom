// Runs one part of the tests and writes down what failed; blood/checks/verdict.mjs judges all parts together.
//   node blood/checks/run-part.mjs PART OF
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'

const [part, of] = process.argv.slice(2).map(Number)
const known = JSON.parse(readFileSync(new URL('known-failures.json', import.meta.url), 'utf8'))
const isKnown = ({ file, test }) => known.some((each) => each.file === file && each.test === test)
/** More failing files than this is not a shaky test, so a second try would only cost time. */
const MOST_TO_RETRY = 12
/** Files that many tests share are then translated once in a part. */
const translated = mkdtempSync(join(tmpdir(), 'bloom-tests-'))

function run(args, report) {
  rmSync(report, { force: true })
  const { status } = spawnSync(
    process.execPath,
    [
      'config/scripts/test-runtime/execution-policy/run-vitest.mjs',
      'run',
      '--config=config/vitest.config.ts',
      '--maxWorkers=4',
      '--reporter=dot',
      '--reporter=json',
      `--outputFile.json=${report}`,
      ...args
    ],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        CI: 'true',
        ORCA_BALANCE_UNIT_SHARDS: '1',
        ORCA_UNIT_MODULE_CACHE_PATH: translated
      }
    }
  )
  if (!existsSync(report)) {
    return { status, tests: null }
  }
  const tests = JSON.parse(readFileSync(report, 'utf8')).testResults.flatMap((each) => {
    const file = relative(process.cwd(), each.name).replaceAll('\\', '/')
    const inFile = each.assertionResults.map(({ fullName, status: state, failureMessages }) => ({
      file,
      test: fullName,
      state,
      why: failureMessages?.[0]?.slice(0, 1500)
    }))
    // A file that does not even load has no tests to name.
    return each.status === 'failed' && !inFile.some(({ state }) => state === 'failed')
      ? [
          ...inFile,
          { file, test: '(the file itself)', state: 'failed', why: each.message?.slice(0, 1500) }
        ]
      : inFile
  })
  return { status, tests }
}

const first = run([`--shard=${part}/${of}`], 'report-first.json')
const failed = (tests) => tests?.filter(({ state }) => state === 'failed') ?? []
const fresh = failed(first.tests).filter((each) => !isKnown(each))
const files = [...new Set(fresh.map(({ file }) => file))]
let shaky = []
if (files.length > 0 && files.length <= MOST_TO_RETRY) {
  console.log(`\nOnce more, alone: ${files.join(', ')}`)
  const second = run(files, 'report-second.json')
  const still = new Set(failed(second.tests).map(({ file, test }) => `${file}\n${test}`))
  shaky = second.tests ? fresh.filter(({ file, test }) => !still.has(`${file}\n${test}`)) : []
}
writeFileSync(
  `tests-${part}.json`,
  JSON.stringify({
    part,
    of,
    // Without a failed test, a bad end means that the run itself broke.
    broke: !first.tests || (first.status !== 0 && failed(first.tests).length === 0),
    count: first.tests?.length ?? 0,
    failed: failed(first.tests).filter((each) => !shaky.includes(each)),
    shaky,
    known: (first.tests ?? [])
      .filter(isKnown)
      .map(({ file, test, state }) => ({ file, test, state }))
  })
)
console.log(
  `\nPart ${part}: ${first.tests?.length ?? 0} tests, ${fresh.length} not expected to fail, ${shaky.length} of those passed the second time.`
)
