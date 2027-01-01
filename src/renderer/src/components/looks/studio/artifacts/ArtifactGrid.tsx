import { useMemo } from 'react'
import { nativeChatArtifactKey } from '#shared/native-chat/artifacts/native-chat-artifact'
import { getNativeChatMessageTimeFormatter } from '#shared/native-chat/transcript/messages/native-chat-message-time'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import type { ArtifactViewProps } from './ArtifactOne'
import { ArtifactThumb } from './ArtifactThumb'
import { artifactDays, artifactTitle, useArtifactClock } from './artifact-labels'

export function ArtifactGrid({ chat, artifacts, onShow }: ArtifactViewProps): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const clock = useArtifactClock()
  const today = useNowSnapshot(60_000, (now) => new Date(now).setHours(12, 0, 0, 0), true)
  const days = useMemo(
    () => artifactDays(artifacts, today, locale, t),
    [artifacts, locale, t, today]
  )
  return (
    <div className="min-h-0 flex-1 overflow-y-auto py-3 pr-2 pl-4 bot-sidebar-scrollbar">
      <div data-studio-artifact-content="" className="flex flex-col gap-3">
        {days.map((day) => (
          <section key={day.key} className="shrink-0">
            <h3 className="mb-2 text-xs text-muted-foreground">{day.name}</h3>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(128px,calc(50%-4px)),1fr))] gap-x-2 gap-y-3">
              {day.artifacts.map((artifact) => (
                <li key={nativeChatArtifactKey(artifact)} className="min-w-0">
                  <button
                    type="button"
                    className="block w-full rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => onShow(artifact)}
                  >
                    <span className="block h-21">
                      <ArtifactThumb chat={chat} artifact={artifact} />
                    </span>
                    <span className="mt-1 flex items-baseline justify-between gap-2 text-xs">
                      <span className="truncate">{artifactTitle(artifact, t)}</span>
                      <span
                        title={getNativeChatMessageTimeFormatter(locale).formatFull(
                          new Date(artifact.at)
                        )}
                        className="shrink-0 text-muted-foreground tabular-nums"
                      >
                        {clock(artifact.at)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
