// Stops when a picture of Orca, or the red icon of the copy before Bloom, is back. The Bloom pictures are made from
// blood/mac/icon-source; a merge of a newer Orca is the likely way an old one returns.
//   --list   also prints every old picture that is known
// old-pictures.json holds the SHA-256 of each old file, and of each picture inside an .icns or .ico.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '../../../..')
const HERE = 'config/scripts/static-analysis/bloom-icons'
/** The one place where Orca's icon means Orca: its own translated pages. */
const STAYS = new Set(['docs/readme/orca-icon.png'])
const PICTURE = /\.(png|jpe?g|gif|webp|svg|ico|icns|car|bmp|tiff?)$/i
/** The start of the Orca drawing, for a copy that is written into a file of code. */
const DRAWING = '177.81311,248.33334'

const old = JSON.parse(readFileSync(join(ROOT, HERE, 'old-pictures.json'), 'utf8'))
const git = (...args) =>
  execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 })
    .split('\0')
    .filter(Boolean)
const known = (bytes) => old[createHash('sha256').update(bytes).digest('hex')]

function picturesInside(file, data) {
  const found = []
  if (/\.icns$/i.test(file) && data.toString('latin1', 0, 4) === 'icns') {
    for (let at = 8, size = 0; at < data.length; at += size) {
      size = data.readUInt32BE(at + 4)
      if (size < 8) {
        break
      }
      found.push(data.subarray(at + 8, at + size))
    }
  } else if (/\.ico$/i.test(file) && data.length > 6) {
    for (let i = 0; i < data.readUInt16LE(4); i++) {
      const at = 6 + i * 16
      const from = data.readUInt32LE(at + 12)
      found.push(data.subarray(from, from + data.readUInt32LE(at + 8)))
    }
  }
  return found
}

const problems = []
// Tracked files and new ones that are not ignored, so it answers before a commit too.
const files = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').filter(
  (file) => PICTURE.test(file) && !STAYS.has(file)
)
for (const file of files) {
  const path = join(ROOT, file)
  if (!existsSync(path)) {
    continue
  }
  const data = readFileSync(path)
  const was = known(data) ?? picturesInside(file, data).map(known).find(Boolean)
  if (was) {
    problems.push(`${file} is the old ${was}`)
  }
}
try {
  for (const file of git('grep', '-z', '-lF', '--untracked', DRAWING, '--', ':/', `:!${HERE}`)) {
    problems.push(`${file} holds the drawing of the Orca`)
  }
} catch (error) {
  // git grep ends with 1 when it finds nothing.
  if (error.status !== 1) {
    throw error
  }
}

if (process.argv.includes('--list')) {
  console.log(Object.values(old).join('\n'))
}
if (problems.length) {
  console.error(`An old picture is back:\n  ${problems.join('\n  ')}`)
  console.error(
    'Use the lotus instead: blood/mac/icon-source holds it, resources/bloom and blood/mac its renders.'
  )
  process.exit(1)
}
console.log(`None of the ${Object.keys(old).length} known old pictures in ${files.length} files.`)
