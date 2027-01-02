// Stops the build when something of the person who made the DMG is in it. Mounts it and reads every file, the hidden
// ones, archives and databases too. The names to look for are read from this Mac; none of them stands here.
//   node blood/mac/dmg/check-private.mjs FILE.dmg CHECKOUT      (CHECKOUT is a built one, for reading an asar)
import { execFileSync } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmdirSync,
  rmSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { homedir, tmpdir, userInfo } from 'node:os'
import { basename, join, relative } from 'node:path'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'

const [dmg, checkout] = process.argv.slice(2)
const builder = join(checkout, 'node_modules/app-builder-lib/package.json')
const asar = createRequire(builder)('@electron/asar')
const run = (program, ...args) => {
  try {
    return execFileSync(program, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return ''
  }
}

/**
 * What may be there, and why. A case has to match what was found and the file it is in.
 * There is none for a name of this user or Mac, for a file or for a link: those always stop the build. Only the
 * certificate of a signed Bloom is left out, byte for byte: it names its owner in every program, and macOS needs it.
 */
const RUNTIMES = /Electron Framework$|MacOS\/Bloom Agents$/
const EXAMPLE =
  /@(?:[a-z]+\.)?(?:example|acme|test|work|ejemplo|ornek)\.(?:com|dev)$|^(?:user|me)@gmail\.com$/
const ALLOWED = [
  {
    what: 'e-mail',
    value: /./,
    where: /\/licenses\/|\/node_modules\//,
    why: 'authors of packages, in their licences and files; the licences ask to keep them'
  },
  {
    what: 'e-mail',
    value: /@(?:openssh|libssh|lysator\.liu|github|gitlab)\.(?:com|org|se)$/,
    where: /./,
    why: 'names of SSH methods and git addresses, not of people'
  },
  {
    what: 'e-mail',
    value: EXAMPLE,
    where: /./,
    why: 'made-up addresses in examples and help texts'
  },
  {
    what: 'e-mail',
    value: /^[a-zA-Z.]*@synchronized\.id\.$|\.self\.@synchronized\.id$/,
    where: /mobile-web\/assets\//,
    why: 'a list of words of a programming language that looks like an address'
  },
  {
    what: 'e-mail',
    value: /^help@stably\.ai$/,
    where: /app\.asar|node-compile-cache|orcad-template\/orcad-server\.js$/,
    why: 'the help address of Orca'
  },
  {
    what: 'e-mail',
    value: /./,
    where:
      /Electron Framework$|MacOS\/Bloom Agents$|agent-browser-[^/]*$|ripgrep\/[^/]*\/rg(?:\.exe)?$/,
    why: 'authors and certificate makers named inside Electron, Node and the browser and search tools, as their makers ship them'
  },
  {
    what: 'e-mail',
    value:
      /^(?:mscdex@mscdex\.net|biljir@pobox\.com|grady@(?:netcom|northcoast)\.com|Brian\.Kelk@cl\.cam\.ac\.uk|thegrendel@theriver\.com|ross@bryson\.demon\.co\.uk)$/,
    where: /orcad-template\/orcad-server\.js$/,
    why: 'authors of the packages and the word list inside the server for Linux; their licences ask to keep them'
  },
  {
    what: 'e-mail',
    value: /^keld@dkuug\.dk$/,
    where: /orcad-template\/targets\/linux-[^/]+\/bin\//,
    why: 'the author of a table in the C library of Linux, in every program that holds it'
  },
  {
    what: 'home folder',
    value: /^\/(?:Users\/lukeed|home\/boxd)$/,
    where: /node_modules\/(?:escalade\/readme|@boxd-sh\/sdk\/README)\.md$/,
    why: 'folders in the examples of two packages'
  },
  {
    what: 'home folder',
    value: /^\/Users\/Shared$/,
    where: /./,
    why: 'the build folder, /Users/Shared/bloom-build; every Mac has /Users/Shared'
  },
  {
    what: 'home folder',
    value: /^\/(?:Users|home)\/(?:you|user|me|tables)$/,
    where: /app\.asar|orcad-template\/(?:orcad-server|out\/cli\/index)\.js$/,
    why: 'made-up folders in examples and help texts'
  },
  {
    what: 'home folder',
    value: /^\/home\/linuxbrew$/,
    where: /\.js$|app\.asar$|node-compile-cache/,
    why: 'the place of Homebrew on Linux'
  },
  {
    what: 'home folder',
    value: /^\/(?:Users|home)\/(?:macos|cj|cloudtest|privacy|admin|runner|chalker)$/,
    where:
      /node_modules\/(?:@koromix|@transcribe-cpp|safer-buffer)\/|ripgrep\/|agent-browser-|Electron Framework$|MacOS\/Bloom Agents$/,
    why: 'build folders of the makers of ready-made parts, as they ship them'
  },
  {
    what: 'key',
    value: /^AKIA/,
    where: RUNTIMES,
    why: 'chance letters in tables inside Electron and Node; the same in the files their makers ship'
  }
]

const user = userInfo().username
const fullName = run('/usr/bin/id', '-F', user).trim()
// A rented Mac, as at GitHub: its user is called "runner", a word that stands in every program.
const ofNobody = process.env.BLOOM_MAC_OF_NOBODY === '1'
const person = [
  user,
  basename(userInfo().homedir),
  fullName,
  ...fullName.split(/\s+/),
  run('/usr/bin/git', '-C', checkout, 'config', 'user.name').trim(),
  run('/usr/bin/git', 'config', '--global', 'user.name').trim(),
  run('/usr/bin/git', 'config', '--global', 'user.email').trim(),
  ...['ComputerName', 'LocalHostName', 'HostName'].map((each) =>
    run('/usr/sbin/scutil', '--get', each).trim()
  ),
  ...(process.env.BLOOM_ALSO_PRIVATE ?? '').split(',')
]
if (ofNobody) {
  person.splice(0, person.length, ...(process.env.BLOOM_ALSO_PRIVATE ?? '').split(','))
  if (isMainThread) {
    console.log(
      'on a Mac of nobody: looks for every kind of private thing, but for no names of a person'
    )
  }
}
for (const home of new Set([userInfo().homedir, homedir()])) {
  try {
    const { oauthAccount } = JSON.parse(readFileSync(join(home, '.claude.json'), 'utf8'))
    person.push(oauthAccount?.emailAddress ?? '', oauthAccount?.displayName ?? '')
  } catch {
    // No Claude on this Mac, or not signed in.
  }
}
const names = [...new Set(person.map((each) => each.trim()).filter((each) => each.length > 3))]
if (names.length < 2 && !ofNobody) {
  throw new Error('the names of this user and Mac could not be read')
}
// One plain search for each, because hundreds of megabytes go through them.
const quotes = (text) => [text, text.replaceAll("'", '’'), text.replaceAll('’', "'")]
const NAMES = [...new Set(names.flatMap(quotes))].map((each) => each.toLowerCase())
const FOLDER = /\/(?:Users|home)\/[A-Za-z0-9._-]+(?=\/)/g
const BEFORE_AT = /[A-Za-z0-9][A-Za-z0-9._%+-]*$/
const AFTER_AT =
  /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.(?:com|net|org|dev|io|nl|de|fr|uk|eu|me|ai|co|app|edu|gov|se|ch|cn|jp|ru|info|name|us|ca|be|at|it|es|pl|br|in|au|nz|dk|no|fi|cz|xyz|email|cloud)(?![A-Za-z0-9-])/
const KEYS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----\s*[A-Za-z0-9+/=]{40}/g,
  /gh[pousr]_[A-Za-z0-9]{36}/g,
  /github_pat_[A-Za-z0-9_]{60,}/g,
  /glpat-[A-Za-z0-9_-]{20}/g,
  /sk-ant-[a-z0-9]+-[A-Za-z0-9_-]{40,}/g,
  /sk-(?:proj-)?[A-Za-z0-9]{40,}/g,
  /xox[abeprs]-\d{8,}-[A-Za-z0-9-]{20,}/g,
  /xapp-\d-[A-Z0-9]+-\d+-[a-f0-9]{20,}/g,
  /lin_(?:api|oauth)_[A-Za-z0-9]{30,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /AIza[A-Za-z0-9_-]{35}/g,
  /ya29\.[A-Za-z0-9_-]{40,}/g,
  /phc_[A-Za-z0-9]{30,}/g,
  /eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/g
]
const LETTER = /[a-z0-9]/
function* places(text, part) {
  for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + part.length)) {
    yield at
  }
}
function* namesIn(text) {
  const small = text.toLowerCase()
  for (const name of NAMES) {
    for (const at of places(small, name)) {
      if (!LETTER.test(small[at - 1] ?? '') && !LETTER.test(small[at + name.length] ?? '')) {
        yield text.slice(at, at + name.length)
      }
    }
  }
}
function* addressesIn(text) {
  for (const at of places(text, '@')) {
    const before = BEFORE_AT.exec(text.slice(Math.max(0, at - 64), at))?.[0]
    const after = before && AFTER_AT.exec(text.slice(at + 1, at + 80))?.[0]
    if (after) {
      yield `${before}@${after}`
    }
  }
}
/** Sign-ins, chats, bots, projects, settings, git history, databases and source maps, by the names they have. */
const FILE =
  /\.map$|\.(?:sqlite3?|db|sqlite-wal|jsonl|p12|pem|key|keychain(?:-db)?|mobileprovision|bak|log)$|(?:^|\/)(?:\.git(?:config|-credentials)?|\.env(?:\..*)?|\.netrc|\.npmrc|\.ssh|\.claude(?:\.json)?|\.codex|\.orca|\.bloom|orca-data\.json|orca-[a-z0-9]+-keypair\.json|\.?credentials\.json|auth\.json|bot\.json|keybindings\.json|id_(?:rsa|ed25519)|\.zsh_history|\.bash_history)(?:\/|$)/i

/** The certificate the app is signed with, or null for a Bloom without one. */
function certificateOf(app) {
  const place = mkdtempSync(join(tmpdir(), 'bloom-certificate-'))
  try {
    run('/usr/bin/codesign', '-d', `--extract-certificates=${join(place, 'it')}`, app)
    const first = join(place, 'it0')
    const certificate = existsSync(first) ? readFileSync(first) : null
    const signer = certificate && new X509Certificate(certificate).subject
    return signer?.includes('CN=Developer ID Application: ') ? certificate : null
  } finally {
    rmSync(place, { recursive: true })
  }
}
let certificate = workerData?.certificate ? Buffer.from(workerData.certificate) : null
let signedFiles = 0
function withoutCertificate(bytes) {
  let at = certificate ? bytes.indexOf(certificate) : -1
  signedFiles += at >= 0 ? 1 : 0
  for (; at >= 0; at = bytes.indexOf(certificate, at)) {
    bytes.fill(0, at, at + certificate.length)
  }
  return bytes
}

const found = new Map()
const allowed = new Map()
let count = 0
function note(what, part, where) {
  // A copy: a piece of a text keeps all of that text in memory.
  const value = Buffer.from(part.slice(0, 80)).toString()
  const reason = ALLOWED.find(
    (each) => each.what === what && each.value.test(value) && each.where.test(where)
  )
  const list = reason ? allowed : found
  const key = reason ?? `${what}: ${value}`
  const seen = list.get(key) ?? { values: new Set(), where: new Set() }
  seen.values.add(value)
  seen.where.add(where)
  list.set(key, seen)
}

const PIECE = 8 * 1024 * 1024
const OVERLAP = 8192
function withoutZeros(bytes) {
  const kept = Buffer.allocUnsafe(bytes.length)
  let length = 0
  for (const byte of bytes) {
    if (byte !== 0) {
      kept[length++] = byte
    }
  }
  return kept.subarray(0, length)
}

function readPiece(bytes, where) {
  const text = bytes.toString('latin1')
  // Many programs keep text with two bytes for each letter, in either order.
  const texts = bytes.includes(0) ? [text, withoutZeros(bytes).toString('latin1')] : [text]
  if (NAMES.some((each) => /[^ -~]/.test(each))) {
    texts.push(bytes.toString('utf8'))
  }
  for (const each of texts) {
    for (const value of namesIn(each)) {
      note('name', value, where)
    }
    for (const [value] of each.matchAll(FOLDER)) {
      note('home folder', value, where)
    }
  }
  for (const value of addressesIn(text)) {
    note('e-mail', value, where)
  }
  for (const key of KEYS) {
    for (const [value] of text.matchAll(key)) {
      note('key', value, where)
    }
  }
}

function lookAt(bytes, where) {
  count++
  if (FILE.test(where)) {
    note('file', basename(where), where)
  }
  if (bytes.subarray(0, 15).toString('latin1') === 'SQLite format 3') {
    note('file', 'a database', where)
  }
  // In pieces that overlap, so that nothing falls between two of them.
  for (let at = 0; at < bytes.length; at += PIECE) {
    readPiece(bytes.subarray(at, at + PIECE + OVERLAP), where)
  }
  unpack(bytes, where)
}

function unpack(bytes, where) {
  if (where.endsWith('.br')) {
    lookAt(brotliDecompressSync(bytes), where.slice(0, -3))
  } else if (/\.(?:gz|tgz)$/.test(where)) {
    lookAt(gunzipSync(bytes), where.replace(/\.t?gz$/, '.tar'))
  } else if (/\.(?:zip|xz|bz2|zst|7z|jar|dmg|pkg)$/.test(where)) {
    note('file', 'an archive this check cannot open', where)
  }
}

/** Every entry below a folder. Not readdirSync's own `recursive`: that follows links, here into /Applications. */
function* entries(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    yield entry
    if (entry.isDirectory()) {
      yield* entries(join(folder, entry.name))
    }
  }
}

const WORKERS = 3
/** Each worker takes its own share of the files; `share` is its number. */
function lookIn(root, share) {
  let turn = 0
  for (const entry of entries(root)) {
    if (turn++ % WORKERS !== share) {
      continue
    }
    const file = join(entry.parentPath, entry.name)
    const where = relative(root, file)
    if (entry.isSymbolicLink()) {
      const to = readlinkSync(file)
      if (to.startsWith('/') && !(where === 'Applications' && to === '/Applications')) {
        note('link', to, where)
      }
    } else if (entry.isDirectory()) {
      if (FILE.test(where)) {
        note('file', entry.name, where)
      }
    } else {
      lookAt(withoutCertificate(readFileSync(file)), where)
      if (file.endsWith('.asar')) {
        // Its files stand one after another, so their text was read; what is packed once more has to be opened.
        for (const name of asar.listPackage(file)) {
          if (FILE.test(name)) {
            note('file', basename(name), `${where}${name}`)
          }
          if (/\.(?:br|gz|tgz|zip|xz|bz2|zst)$/.test(name)) {
            unpack(asar.extractFile(file, name.slice(1)), `${where}${name}`)
          }
        }
      }
    }
  }
}

if (!isMainThread) {
  lookIn(workerData.place, workerData.share)
  parentPort.postMessage({
    count,
    signedFiles,
    found,
    allowed: [...allowed].map(([{ why }, seen]) => [why, seen])
  })
} else {
  const place = mkdtempSync(join(tmpdir(), 'bloom-dmg-'))
  const attach = ['attach', '-quiet', '-nobrowse', '-readonly', '-mountpoint', place, dmg]
  execFileSync('/usr/bin/hdiutil', attach)
  const reports = []
  try {
    certificate = certificateOf(join(place, 'Bloom.app'))
    lookAt(
      Buffer.from(run('/usr/sbin/diskutil', 'info', place).replaceAll(place, '')),
      'the name of the disk image'
    )
    lookAt(
      Buffer.from(run('/usr/bin/xattr', '-lr', place).replaceAll(place, '')),
      'the extra attributes of the files'
    )
    reports.push({
      count,
      signedFiles,
      found,
      allowed: [...allowed].map(([{ why }, seen]) => [why, seen])
    })
    const work = Array.from({ length: WORKERS }, (_, share) => {
      const worker = new Worker(new URL(import.meta.url), {
        argv: process.argv.slice(2),
        workerData: { place, share, certificate }
      })
      return new Promise((done, fail) => worker.once('message', done).once('error', fail))
    })
    reports.push(...(await Promise.all(work)))
  } finally {
    execFileSync('/usr/bin/hdiutil', ['detach', '-quiet', place])
    rmdirSync(place)
  }
  report(reports)
}

function together(lists) {
  const all = new Map()
  for (const [key, { values, where }] of lists.flatMap((each) => [...each])) {
    const seen = all.get(key) ?? { values: new Set(), where: new Set() }
    values.forEach((each) => seen.values.add(each))
    where.forEach((each) => seen.where.add(each))
    all.set(key, seen)
  }
  return all
}

function report(reports) {
  const total = reports.reduce((sum, each) => sum + each.count, 0)
  console.log(
    `${total} files read for ${names.length} names of this user and Mac, home folders, addresses, keys and files`
  )
  const signed = reports.reduce((sum, each) => sum + each.signedFiles, 0)
  if (signed > 0) {
    console.log(`left out, in ${signed} files: the certificate, which names its owner`)
  }
  for (const [why, { values, where }] of together(reports.map((each) => each.allowed))) {
    console.log(`allowed, in ${where.size} files: ${why}\n   ${[...values].slice(0, 8).join(', ')}`)
  }
  const wrong = together(reports.map((each) => each.found))
  for (const [what, { where }] of wrong) {
    console.log(`FOUND ${what}\n   ${[...where].slice(0, 4).join('\n   ')}`)
  }
  if (wrong.size > 0) {
    console.log(`${wrong.size} things that may not be in a DMG for everyone`)
    process.exitCode = 1
  }
}
