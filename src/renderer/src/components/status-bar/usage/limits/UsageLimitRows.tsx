import { UsageMeterRow } from './UsageMeterRow'
import { usePercentText } from './use-percent-text'
import type { UsageLimit } from './usage-limits'

/** An agent's limits, each with its bar. */
export function UsageLimitRows({ limits }: { limits: readonly UsageLimit[] }): React.JSX.Element {
  const percentText = usePercentText()
  return (
    <>
      {limits.map((limit) => (
        <UsageMeterRow
          key={limit.id}
          label={limit.label}
          remark={[limit.left, limit.reset].filter(Boolean).join(' · ')}
          value={limit.usedPercent === null ? null : percentText(limit.usedPercent)}
          usedPercent={limit.usedPercent}
          high={limit.high}
          passedPercent={limit.passedPercent}
          blocked={limit.blocked}
        />
      ))}
    </>
  )
}
