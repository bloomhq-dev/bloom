// Stops at a text that still calls this app Orca. Its message says what to do; src/shared/bloom/orca-stays.ts is the list.
//   --list   also prints every text that keeps the name, by reason
//   --built  also reads out/, so that a part of the build that does not change the name is found
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { brotliDecompressSync } from 'node:zlib'
import { runnerImport } from 'vite'

const ROOT = resolve(import.meta.dirname, '../../../..')
const LIST = 'src/shared/bloom/orca-stays.ts'
process.chdir(ROOT)

const load = async (file) => (await runnerImport(join(ROOT, file))).module
const [source, catalogs, name, stays] = await Promise.all([
  load('config/build-plugins/bloom-name-source.ts'),
  load('config/build-plugins/bloom-name-catalogs.ts'),
  load('src/shared/bloom/bloom-name.ts'),
  load(LIST)
])

const counts = { changed: 0, languages: 0 }
const kept = new Map()
const problems = []
const keep = (why, where, text) => kept.set(why, [...(kept.get(why) ?? []), { where, text }])
const short = (text) => text.replace(/\s+/g, ' ').trim().slice(0, 180)
const mentions = (text) => text.match(/\bOrca\b/g)?.length ?? 0
const slashed = (path) => relative(ROOT, resolve(path)).split(sep).join('/')

function filesIn(folder, kind) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((each) => {
    const path = join(folder, each.name)
    if (each.isDirectory()) {
      return each.name === 'node_modules' ? [] : filesIn(path, kind)
    }
    return kind.test(each.name) ? [path] : []
  })
}

/** Texts a build may still hold with the name Orca, without the escapes and quotes that a minifier changes. */
const leftInSource = new Set()
const bare = (text) =>
  text.replace(/bloom/gi, 'Orca').replace(/\\(?:u[\da-f]{4}|.)|\{\{\w+\}\}|[^a-z\d]/gi, '')

function checkCode() {
  const compared = source.comparedOnce()
  const code = /(?<!\.test|\.fixture|\.d)\.[cm]?tsx?$/
  for (const path of ['src', 'mobile/src', 'mobile/app', 'mobile/web-entry'].flatMap((folder) =>
    filesIn(folder, code)
  )) {
    const file = slashed(path)
    const text = readFileSync(path, 'utf8')
    const { edits, left } = source.bloomSourceTexts(file, text, compared)
    counts.changed += edits.length
    for (const each of left) {
      const where = `${file}:${text.slice(0, each.at).split('\n').length}`
      leftInSource.add(bare(each.text))
      if (each.why) {
        keep(each.why, where, each.text)
      } else {
        problems.push({ where, text: each.text, kind: 'code' })
      }
    }
  }
}

const flat = (catalog, path = '') =>
  Object.entries(catalog).flatMap(([key, value]) =>
    typeof value === 'string' ? [[path + key, value]] : flat(value, `${path}${key}.`)
  )

function checkCatalogs() {
  for (const [folder, onPhone] of [
    ['src/renderer/src/i18n/locales', false],
    ['mobile/src/i18n/locales', true]
  ]) {
    for (const file of readdirSync(folder).filter((each) => each.endsWith('.json'))) {
      const locale = file.slice(0, -5)
      const before = JSON.parse(readFileSync(join(folder, file), 'utf8'))
      const original = new Map(flat(before))
      counts.languages += 1
      if (!catalogs.knowsLanguage(locale)) {
        problems.push({ where: `${folder}/${file}`, text: locale, kind: 'language' })
      }
      for (const [key, text] of flat(catalogs.withBloomNames(locale, before, onPhone))) {
        counts.changed += mentions(original.get(key)) > mentions(text) ? 1 : 0
        if (mentions(text) > 0) {
          leftInSource.add(bare(text))
        }
        if (locale !== 'en' || mentions(text) === 0) {
          continue
        }
        const reasons = [...name.whyOrcaStays(text, onPhone).values()]
        if (reasons.length < mentions(text)) {
          problems.push({ where: `${folder}/${file} ${key}`, text, kind: 'catalog' })
        } else {
          keep(reasons[0], `${folder}/${file} ${key}`, text)
        }
      }
    }
  }
}

/** Other files with texts in them, such as the words on a card in Lark. */
function checkTables() {
  for (const path of filesIn('src', /\.json$/)) {
    const file = slashed(path)
    const text = readFileSync(path, 'utf8')
    if (mentions(text) === 0 || /\/i18n\/|fixture|package\.json$/.test(file)) {
      continue
    }
    const why = stays.FILES_LEFT.find(({ where }) =>
      where.some((each) => each.test(`/${file}`))
    )?.why
    if (why) {
      flat(JSON.parse(text)).forEach(([, each]) => leftInSource.add(bare(each)))
      keep(why, file, file)
    } else if (!catalogs.LANGUAGE_TABLE.test(file)) {
      problems.push({ where: file, text: 'a file with texts', kind: 'table' })
    }
  }
}

function checkPagesAndPrograms() {
  for (const path of filesIn('src/renderer', /(?<!fixtures)\.html$/)) {
    const html = source.withBloomNameInTitle(readFileSync(path, 'utf8'))
    const title = /<title>[^<]*<\/title>/.exec(html)?.[0] ?? ''
    if (mentions(title) > 0) {
      problems.push({ where: slashed(path), text: title, kind: 'page' })
    }
  }
  const tracked = execFileSync(
    'git',
    // No \b: git on a Mac does not know it.
    [
      'grep',
      '-nIE',
      '["\'>]([^"\'<]*[^"\'<A-Za-z0-9_])?Orca([^A-Za-z0-9_]|$)',
      '--',
      'native',
      'resources'
    ],
    { encoding: 'utf8', maxBuffer: 1 << 26 }
  )
  for (const line of tracked.trim().split('\n')) {
    const [, where, text] = /^([^:]+:\d+):(.*)$/.exec(line) ?? []
    if (
      !where ||
      /^resources\/skills\/|\.(?:md|txt|lock)?:|\/(?:Tests?|tests?)\/|package\.json:/.test(
        `${where}:`
      ) ||
      /^\s*(?:#|\/\/|\*|""")/.test(text) ||
      !/\.(?:swift|py|ps1|rs|json|sh|plist|manifest|strings)$|\/bin\//.test(
        where.replace(/:\d+$/, '')
      )
    ) {
      continue
    }
    const why = stays.SHIPPED_AS_IS.find((each) =>
      each.where.some((pattern) => pattern.test(`${where}:${text}`))
    )?.why
    if (why) {
      keep(why, where, text)
    } else if (mentions(text.replace(/\/\/.*$/, '')) > 0) {
      problems.push({ where, text, kind: 'program' })
    }
  }
}

const recognised = (text) =>
  stays.RECOGNISED.some(({ where }) => where.some((pattern) => pattern.test(text)))

/** The rule changes nothing twice, so a text it would still change in out/ was not read while building. */
function checkBuilt() {
  const folders = ['cli', 'main', 'preload', 'renderer', 'shared', 'web', 'mobile-web']
    .map((folder) => join('out', folder))
    .filter((folder) => existsSync(folder))
  if (folders.length === 0) {
    problems.push({ where: 'out/', text: 'there is no build', kind: 'built' })
  }
  for (const path of folders.flatMap((folder) => filesIn(folder, /\.(?:[cm]?js|html)(?:\.br)?$/))) {
    const bytes = readFileSync(path)
    const text = (path.endsWith('.br') ? brotliDecompressSync(bytes) : bytes).toString('utf8')
    if (!/\bOrca\b/.test(text) || /\.(?:test|map)\./.test(path)) {
      continue
    }
    const file = slashed(path).replace(/\.br$/, '')
    const onPhone = file.startsWith('out/mobile-web/')
    if (file.endsWith('.js') || /\.[cm]js$/.test(file)) {
      const as = `${onPhone ? 'mobile/' : ''}src/${file.slice(4).replace(/\.[cm]?js$/, '.ts')}`
      for (const edit of source.bloomSourceTexts(as, text, source.comparedOnce()).changes) {
        // A whole catalog as one text; its entries are checked by themselves.
        if (!/^['`]?\{\\?"/.test(edit) && !recognised(edit) && !leftInSource.has(bare(edit))) {
          problems.push({ where: file, text: edit, kind: 'built' })
        }
      }
    } else if (file.endsWith('.html') && mentions(/<title>[^<]*/.exec(text)?.[0] ?? '') > 0) {
      problems.push({ where: file, text: /<title>[^<]*/.exec(text)[0], kind: 'built' })
    }
  }
}

const WHAT_TO_DO = {
  code: `The code looks for this text elsewhere, or it is one word alone, so the build did not dare to change it.
  - It names this app, and only this build writes and reads it: add it to SAME_BUILD, or its file to ONE_WORD.
  - It can come from a server, the phone app or saved data, or it is no text for a person: add it to RECOGNISED or
    ONE_WORD_LEFT, with the reason.`,
  language: `This language has no words of its own for an account and a server yet: add it to ACCOUNT_OR_SERVER in
  config/build-plugins/bloom-name-catalogs.ts, and to GRAMMAR if a name changes the words around it.`,
  table: `No build plugin reads this file. Languages by name: let LANGUAGE_TABLE in
  config/build-plugins/bloom-name-catalogs.ts match it. No text for a person: add it to FILES_LEFT, with the reason.`,
  catalog: 'Make the rule reach it, or say in ORCA_STAYS why it stays.',
  page: 'Make the rule reach it, or say in ORCA_STAYS why it stays.',
  program: `No build changes this file. Write Bloom there, take the name from the app while it runs (OwnAppName in
  Swift), or say in SHIPPED_AS_IS why it stays.`,
  built: `The source is right, and the build still says Orca: the part of the build that made this file does not use
  createBloomNameSourcePlugin(). Add it there, as in config/build-plugins/sandboxed-script-bundles.ts.`
}

checkCode()
checkCatalogs()
checkTables()
checkPagesAndPrograms()
if (process.argv.includes('--built')) {
  checkBuilt()
}

const total = [...kept.values()].reduce((sum, each) => sum + each.length, 0)
if (process.argv.includes('--list')) {
  for (const [why, all] of [...kept].sort(([, a], [, b]) => b.length - a.length)) {
    console.log(`\n## ${why} (${all.length})`)
    for (const { where, text } of new Map(all.map((each) => [each.text, each])).values()) {
      console.log(`- ${where} | ${short(text)}`)
    }
  }
}
if (problems.length > 0) {
  console.error(
    `Bloom's name: ${problems.length} text(s) still say Orca, and the list does not say why.\n`
  )
  for (const [kind, what] of Object.entries(WHAT_TO_DO)) {
    const these = problems.filter((each) => each.kind === kind)
    if (these.length > 0) {
      these
        .slice(0, 40)
        .forEach(({ where, text }) => console.error(`  ${where}\n      ${short(text)}`))
      console.error(
        `${these.length > 40 ? `  and ${these.length - 40} more\n` : ''}\n  ${what}\n  The list: ${LIST}\n`
      )
    }
  }
  process.exitCode = 1
} else {
  console.log(
    `Bloom's name: in order. ${counts.changed} places say Bloom, ${total} texts keep Orca for ${kept.size} reasons, ` +
      `${counts.languages} catalogs.`
  )
}
