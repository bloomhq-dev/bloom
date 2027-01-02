import { openCloudSettings } from './open-cloud-settings'

/** What is wrong, above the list, and the way to where it is put right. */
export function CloudNotice({
  text,
  way,
  onLeave
}: {
  text: string
  way: string
  onLeave: () => void
}): React.JSX.Element {
  return (
    <p role="alert" className="shrink-0 px-3.5 pb-1.5 text-xs text-destructive">
      {text}{' '}
      <button
        type="button"
        className="text-foreground underline underline-offset-2"
        onClick={() => {
          onLeave()
          openCloudSettings()
        }}
      >
        {way}
      </button>
    </p>
  )
}
