import { getLinuxDisplayServer } from '../renderer/renderer-runtime'
import { parseWindowMaterialArgument } from '#shared/app-lifecycle/windows/window-material'
import { parseSystemHourCycleArgument } from '#shared/i18n/system-hour-cycle'
import type { PreloadApi } from '../api-types'

type PlatformInfo = ReturnType<PreloadApi['platform']['get']>

/** Bloom on a Mac runs with a home folder inside its own copy (blood/mac/own-folders.sh), and its terminals with it. */
function homeInsideCopy(): string | null {
  const copy = process.env.ORCA_BLOOD_COPY
  const home = process.env.HOME
  return copy && home === `${copy}/home` ? home : null
}

// Process-lifetime values are cached for frequent renderer reads.
let platformInfo: PlatformInfo | undefined

function resolvePlatformInfo(): PlatformInfo {
  return Object.freeze({
    platform: process.platform,
    // The sandbox cannot require node:os; use Electron's process API.
    osRelease:
      (process as NodeJS.Process & { getSystemVersion?: () => string }).getSystemVersion?.() ?? '',
    arch: process.arch,
    shell: process.env.SHELL?.trim() || process.env.ComSpec?.trim() || '',
    ownHome: homeInsideCopy(),
    displayServer: getLinuxDisplayServer(),
    windowMaterial: parseWindowMaterialArgument(process.argv),
    hourCycle: parseSystemHourCycleArgument(process.argv)
  })
}

export const platformApi = {
  get: () => (platformInfo ??= resolvePlatformInfo())
} satisfies PreloadApi['platform']
