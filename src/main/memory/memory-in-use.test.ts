import { expect, it } from 'vitest'
import { parseVmStatAvailable } from './memory-in-use'

// A count missed here would show a Mac as nearly full, or as nearly empty.
it('counts free, file-backed and purgeable pages of vm_stat, with its own page size', () => {
  const vmStat = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                               12345.
Pages active:                            901234.
Pages inactive:                          890123.
Pages speculative:                         4567.
Pages wired down:                        234567.
Pages purgeable:                          10000.
"Translation faults":                1234567890.
File-backed pages:                       500000.
Anonymous pages:                        1290000.
Pages occupied by compressor:            300000.
`
  expect(parseVmStatAvailable(vmStat)).toBe((12345 + 500000 + 10000) * 16384)
  expect(parseVmStatAvailable(vmStat.replace('File-backed', 'Other'))).toBeNull()
  expect(parseVmStatAvailable('')).toBeNull()
})
