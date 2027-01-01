import {
  takeOwnWindowStep,
  type OwnWindowStep
} from '../tab-bar/own-browser-window/own-browser-window-focus'

/** An unseen stop for Tab that hands the focus on to the part of the window that looks next. */
export function OwnWindowStepStop({ step }: { step: OwnWindowStep }): React.JSX.Element {
  return (
    <span
      tabIndex={0}
      data-own-window-step={step}
      className="pointer-events-none absolute size-px opacity-0"
      onFocus={(event) => takeOwnWindowStep(step, event.relatedTarget)}
    />
  )
}
