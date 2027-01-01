// Judges the tests of all parts. Red when something fails that is not in known-failures.json, and also when something
// in that list passes again or is gone: then its line has to go, so that the list stays true.
//   node blood/checks/verdict.mjs FOLDER
import { appendFileSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const folder = process.argv[2]
const known = JSON.parse(readFileSync(new URL('known-failures.json', import.meta.url), 'utf8'))
const parts = readdirSync(folder)
  .filter((file) => /^tests-\d+\.json$/.test(file))
  .map((file) => JSON.parse(readFileSync(join(folder, file), 'utf8')))
const key = ({ file, test }) => `${file}\n${test}`
const name = ({ file, test }) => `\`${file}\`: ${test}`
const isKnown = new Set(known.map(key))
const seen = new Map(parts.flatMap((part) => part.known).map((each) => [key(each), each.state]))
const fresh = parts.flatMap((part) => part.failed).filter((each) => !isKnown.has(key(each)))
const shaky = parts.flatMap((part) => part.shaky)
// A test that passes only now and then may do either; say so with "sometimes" in the list.
const again = known.filter((each) => !each.sometimes && seen.get(key(each)) === 'passed')
const gone = known.filter((each) => !seen.has(key(each)))
const noReason = known.filter((each) => !each.why)
const expected = parts[0]?.of ?? 0
const missing = Array.from({ length: expected }, (_, index) => index + 1).filter(
  (part) => !parts.some((each) => each.part === part && !each.broke)
)
const whole = expected > 0 && missing.length === 0
const lines = [
  `## Tests: ${parts.reduce((sum, part) => sum + part.count, 0)} run, ${known.length} known to fail`,
  ...(whole
    ? []
    : ['', `**Not complete.** Broken or missing parts: ${missing.join(', ') || 'all'}`]),
  ...list('Fails, and is not in the list', fresh),
  // An incomplete run says nothing about these two.
  ...(whole ? list('Passes again: take it out of blood/checks/known-failures.json', again) : []),
  ...(whole
    ? list('Is not there any more: take it out of blood/checks/known-failures.json', gone)
    : []),
  ...list('Has no reason in blood/checks/known-failures.json', noReason),
  ...list('Failed once and passed the second time; this does not make it red', shaky)
]
function list(title, tests) {
  return tests.length ? ['', `### ${title}`, '', ...tests.map((each) => `- ${name(each)}`)] : []
}
const text = `${lines.join('\n')}\n`
console.log(text)
for (const each of fresh) {
  console.log(`--- ${name(each)}\n${each.why ?? ''}\n`)
}
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, text)
}
const red =
  !whole || fresh.length + noReason.length > 0 || (whole && again.length + gone.length > 0)
console.log(red ? 'Red.' : 'Green.')
process.exit(red ? 1 : 0)
