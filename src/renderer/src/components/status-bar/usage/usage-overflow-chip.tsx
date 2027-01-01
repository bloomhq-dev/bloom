import React from 'react'

/** Stands in for the chips a narrow bar leaves out; the Usage pop-up lists them. */
export function UsageOverflowChip({
  hiddenCount,
  providerCount
}: {
  hiddenCount: number
  providerCount: number
}): React.JSX.Element {
  return (
    <span className="inline-grid h-4 items-center justify-items-center rounded-full border border-border px-1.5 text-[11px] font-medium tabular-nums text-foreground">
      {/* Why: reserve the widest count so the measured width doesn't depend on how many are hidden. */}
      <span aria-hidden="true" className="invisible col-start-1 row-start-1">
        +{providerCount}
      </span>
      <span className="col-start-1 row-start-1">+{Math.max(1, hiddenCount)}</span>
    </span>
  )
}
