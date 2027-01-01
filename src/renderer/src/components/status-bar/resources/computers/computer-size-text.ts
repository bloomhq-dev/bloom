import type { Translate } from '@/i18n/use-translate'

const GIB = 1024 ** 3

const short = (value: number): string =>
  String(value < 10 ? Number(value.toFixed(1)) : Math.round(value))

/** "31 of 48 GB": both in the unit of the whole. */
export function memoryOfText(usedBytes: number, totalBytes: number, t: Translate): string {
  return t('resourceManager.computers.memoryOf', '{{used}} of {{total}} GB', {
    used: short(usedBytes / GIB),
    total: Number((totalBytes / GIB).toFixed(1))
  })
}

// Why: Finder counts disks in powers of ten and Windows in powers of two; match what the person sees there.
export function diskSizeText(bytes: number): string {
  const unit = navigator.userAgent.includes('Windows') ? 1024 : 1000
  const gigabytes = bytes / unit ** 3
  return gigabytes < unit ? `${short(gigabytes)} GB` : `${Number((gigabytes / unit).toFixed(1))} TB`
}
