import type { Translate } from '@/i18n/use-translate'
import { FULL_PERCENT, percentOf } from '../computers/computer-limits'
import type { ShownVitals } from './use-computer-vitals'

export type ComputerVitalReading = {
  id: 'cpu' | 'ram' | 'disk'
  label: string
  /** Null while unread. */
  percent: number | null
  high: boolean
}

const UNREAD = '–'

export function formatVitalPercent(percent: number | null): string {
  return percent === null ? UNREAD : `${percent}%`
}

export function computerVitalReadings(
  vitals: ShownVitals | null,
  t: Translate
): ComputerVitalReading[] {
  const cpu = vitals?.cpuPercent == null ? null : Math.round(vitals.cpuPercent)
  const memory = vitals?.memory ?? null
  const disk = vitals?.disk ?? null
  const ram = memory && percentOf(memory.usedBytes, memory.totalBytes)
  const diskUsed = disk && percentOf(disk.totalBytes - disk.freeBytes, disk.totalBytes)
  const isFull = (percent: number | null): boolean => percent !== null && percent >= FULL_PERCENT
  return [
    {
      id: 'cpu',
      label: t('resourceManager.computer.cpu', 'CPU'),
      percent: cpu,
      high: vitals?.isBusy ?? false
    },
    { id: 'ram', label: t('resourceManager.computer.ram', 'RAM'), percent: ram, high: isFull(ram) },
    {
      id: 'disk',
      label: t('resourceManager.computer.disk', 'Disk'),
      percent: diskUsed,
      high: isFull(diskUsed)
    }
  ]
}
