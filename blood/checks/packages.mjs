// Red for a serious hole in a package of the app that has a repair and is not in accepted-packages.json.
//   node blood/checks/packages.mjs
import { spawnSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'

const accepted = JSON.parse(
  readFileSync(new URL('accepted-packages.json', import.meta.url), 'utf8')
)
const today = new Date().toISOString().slice(0, 10)
const { stdout, stderr } = spawnSync('pnpm', ['audit', '--json', '--ignore-pnpmfile'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024
})
let advisories
try {
  advisories = Object.values(JSON.parse(stdout).advisories)
} catch {
  console.error(
    `The list of holes could not be read. This says nothing about the packages.\n${stderr}${stdout}`
  )
  process.exit(1)
}
const serious = advisories.filter(({ severity }) => severity === 'high' || severity === 'critical')
const act = []
const wait = []
for (const each of serious) {
  const line = `${each.module_name}: ${each.title} (${each.severity}, repaired in ${each.patched_versions}) ${each.url}`
  const entry = accepted.find(({ id }) => id === each.github_advisory_id)
  if (!each.patched_versions || each.patched_versions === '<0.0.0') {
    wait.push(`${line}. There is no repair yet.`)
  } else if (entry && entry.until >= today) {
    wait.push(`${line}. Accepted until ${entry.until}: ${entry.why}`)
  } else {
    act.push(line)
  }
}
const list = (title, lines) =>
  lines.length ? ['', `### ${title}`, '', ...lines.map((line) => `- ${line}`)] : []
const text = `${['## Packages of the app', '', `${advisories.length} notices, ${serious.length} serious.`, ...list('Update these', act), ...list('Serious, but nothing to do now', wait)].join('\n')}\n`
console.log(text)
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, text)
}
process.exit(act.length > 0 ? 1 : 0)
