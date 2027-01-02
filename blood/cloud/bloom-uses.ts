// What Bloom with all its helpers uses on this computer, read from Linux's own list of processes.
import { readdirSync, readFileSync } from 'node:fs'

const TICKS_PER_SECOND = 100

function tree(root: number): { mb: number; seconds: number } {
  const all = readdirSync('/proc')
    .filter((name) => /^\d+$/.test(name))
    .flatMap((pid) => {
      try {
        const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
        const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
        const pss = /^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))
        return [
          {
            pid: Number(pid),
            parent: Number(fields[1]),
            seconds: (Number(fields[11]) + Number(fields[12])) / TICKS_PER_SECOND,
            mb: Number(pss?.[1] ?? 0) / 1024
          }
        ]
      } catch {
        return []
      }
    })
  const ours = new Set([root])
  for (let size = 0; size !== ours.size;) {
    size = ours.size
    for (const { pid, parent } of all) {
      if (ours.has(parent)) {
        ours.add(pid)
      }
    }
  }
  const mine = all.filter(({ pid }) => ours.has(pid))
  return {
    mb: mine.reduce((sum, { mb }) => sum + mb, 0),
    seconds: mine.reduce((sum, { seconds }) => sum + seconds, 0)
  }
}

/** Says what came on top since now: memory shared between processes is counted once. */
export function bloomUses(root: number): () => string {
  if (process.platform !== 'linux') {
    return () => 'not measured on this system'
  }
  const before = tree(root)
  const began = Date.now()
  return () => {
    const now = tree(root)
    const cores = (now.seconds - before.seconds) / ((Date.now() - began) / 1000)
    return `${Math.round(before.mb)} MB before, ${Math.round(now.mb)} MB now; ${cores.toFixed(2)} of a core since the yes`
  }
}
