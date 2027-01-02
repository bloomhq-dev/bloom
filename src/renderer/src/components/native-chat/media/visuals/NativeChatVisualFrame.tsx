import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import {
  NATIVE_CHAT_VISUAL_FRAME_NAME_PREFIX,
  NATIVE_CHAT_VISUAL_PONG_TIMEOUT_MS,
  buildNativeChatVisualDocument,
  nativeChatVisualPingMessage,
  newNativeChatVisualChannel,
  nativeChatVisualThemeMessage,
  readNativeChatVisualFrameMessage,
  readNativeChatVisualPong
} from '../../../../../../shared/native-chat/visuals/native-chat-visual-shell'
import type { NativeChatVisualDocument } from './native-chat-visual-read-client'
import { createNativeChatVisualHeightGovernor } from '../../../../../../shared/native-chat/visuals/native-chat-visual-height-governor'
import type { ReaderGesture } from '../../viewport/scroll/native-chat-autoscroll'
import { NativeChatVisualImageDialog } from './NativeChatVisualImageDialog'
import { nativeChatVisualOpenableImages } from './native-chat-visual-openable-images'
import { useTranslate } from '@/i18n/use-translate'
import { useNativeChatVisualTheme } from './use-native-chat-visual-theme'
import { useWebviewDragPassthroughActive } from '../../../browser-pane/host-guest/drag/use-webview-drag-passthrough-active'

/** Height reserved before a visual reports its own, so the reply below does not jump far. */
export const NATIVE_CHAT_VISUAL_RESERVED_HEIGHT = 160
/** Matches the `size-6` action bar plus `mb-1` gap rendered above a live visual frame. */
export const NATIVE_CHAT_VISUAL_HEADER_HEIGHT = 28
const KEPT_VISUAL_HEIGHTS = 64 * 2 // A visual can have both a revision and a file key.
const keptVisualHeights = new Map<string, number>()

export function peekRememberedVisualHeight(key: string): number | undefined {
  return keptVisualHeights.get(key)
}

function rememberVisualHeight(key: string, height: number): void {
  keptVisualHeights.delete(key)
  keptVisualHeights.set(key, height)
  while (keptVisualHeights.size > KEPT_VISUAL_HEIGHTS) {
    const oldest = keptVisualHeights.keys().next().value
    if (oldest === undefined) {
      break
    }
    keptVisualHeights.delete(oldest)
  }
}
// Allow one link per Chromium activation window so one click cannot open multiple pages.
const LINK_COOLDOWN_MS = 5_000

/** Use an opaque script-only frame and restyle in place; unanswered later loads retire it as a tripwire, not a security boundary. */
export function NativeChatVisualFrame({
  document: visual,
  title,
  themeScope,
  heightMemoryKey,
  onRetired,
  onReaderGesture,
  enlargeOn = 'dblclick',
  onEnlarge,
  onEscape,
  onLinkInApp
}: {
  document: NativeChatVisualDocument
  title: string
  /** An element already mounted where the frame sits, so the first paint wears that scope's theme. */
  themeScope: RefObject<Element | null>
  /** Stable visual identity so hidden placeholders reuse the last measured height across mounts. */
  heightMemoryKey?: string
  onRetired: () => void
  /** Uncancelled input; the transcript owner checks whether the conversation moved. */
  onReaderGesture?: (gesture: ReaderGesture) => void
  /** The press that asks for the whole page; a double one is left to pages that run scripts. */
  enlargeOn?: 'click' | 'dblclick'
  onEnlarge?: () => void
  /** Escape pressed in the page; what owns the frame hears no keys of it. */
  onEscape?: () => void
  /** A link in the page opened in the app itself, so what lies over the app has to go. */
  onLinkInApp?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const theme = useNativeChatVisualTheme(themeScope)
  // Why: a frame takes the pointer stream from Orca's document, so a tab dragged over it could not drop here.
  const dragPassthrough = useWebviewDragPassthroughActive()
  // The latest theme for the next document build and the load-time post, without rebuilding on it.
  const themeRef = useRef(theme)
  const onReaderGestureRef = useRef(onReaderGesture)
  const askedRef = useRef({ onEnlarge, onEscape, onLinkInApp })
  const revisionRef = useRef(visual.revision)
  const heightMemoryKeyRef = useRef(heightMemoryKey)
  useLayoutEffect(() => {
    themeRef.current = theme
    onReaderGestureRef.current = onReaderGesture
    askedRef.current = { onEnlarge, onEscape, onLinkInApp }
    revisionRef.current = visual.revision
    heightMemoryKeyRef.current = heightMemoryKey
  }, [onEnlarge, onEscape, onLinkInApp, heightMemoryKey, onReaderGesture, theme, visual.revision])
  const loadsRef = useRef(0)
  // The latest later load still awaiting an answer, and the timer that retires the frame.
  const unansweredRef = useRef<{ id: number; timer: ReturnType<typeof setTimeout> } | null>(null)

  // Fail closed: only visuals explicitly verified to have no host-resolved local images get CDN access.
  const allowExternalOrigins = visual.hasLocalImages === false
  const staticLinksRef = useRef(visual.staticLinks)
  const allowExternalOriginsRef = useRef(allowExternalOrigins)
  useLayoutEffect(() => {
    staticLinksRef.current = visual.staticLinks
    allowExternalOriginsRef.current = allowExternalOrigins
  }, [allowExternalOrigins, visual.staticLinks])

  const images = nativeChatVisualOpenableImages(visual)
  const imagesRef = useRef(images)
  useLayoutEffect(() => {
    imagesRef.current = images
  }, [images])
  // By value: an equal list must not reload the page.
  const imagePlaces = images.map(({ place }) => place).join()
  const imageLabel = t('components.native-chat.composer.viewAttachment', 'View image')
  const runsScripts = allowExternalOrigins && /<script\b|\son\w+\s*=/i.test(visual.html)
  const pagePress = onEnlarge && (enlargeOn === 'click' || !runsScripts) ? enlargeOn : undefined
  const forwardEscape = onEscape !== undefined
  const [openImage, setOpenImage] = useState<number | null>(null)

  // Built once per revision: the theme at build time paints first, later themes arrive by message.
  const built = useMemo(() => {
    const channel = newNativeChatVisualChannel()
    return {
      channel,
      srcDoc: buildNativeChatVisualDocument({
        html: visual.html,
        channel,
        theme: themeRef.current,
        allowExternalOrigins,
        images: {
          places: imagePlaces ? imagePlaces.split(',').map(Number) : [],
          label: imageLabel,
          page: pagePress
        },
        forwardEscape
      })
    }
  }, [allowExternalOrigins, forwardEscape, imageLabel, imagePlaces, pagePress, visual.html])

  const [reported, setReported] = useState<{ channel: string; height: number }>()
  // The same HTML can have a different height in another pane.
  const measuredHeight = reported?.channel === built.channel ? reported.height : undefined
  const height =
    measuredHeight ??
    (heightMemoryKey ? keptVisualHeights.get(heightMemoryKey) : undefined) ??
    keptVisualHeights.get(visual.revision) ??
    reported?.height ??
    NATIVE_CHAT_VISUAL_RESERVED_HEIGHT

  // Attach before paint so an early postMessage from srcDoc cannot land before the listener exists.
  useLayoutEffect(() => {
    const frame = frameRef.current
    loadsRef.current = 0
    const governor = createNativeChatVisualHeightGovernor()
    let deferred: ReturnType<typeof setTimeout> | null = null
    let latestReported: number | null = null
    let lastLinkAt = -Infinity
    const applyHeight = (): void => {
      deferred = null
      if (latestReported === null) {
        return
      }
      const decision = governor.decide(latestReported, performance.now())
      if (decision.kind === 'apply') {
        rememberVisualHeight(revisionRef.current, decision.height)
        if (heightMemoryKeyRef.current && heightMemoryKeyRef.current !== revisionRef.current) {
          rememberVisualHeight(heightMemoryKeyRef.current, decision.height)
        }
        setReported({ channel: built.channel, height: decision.height })
      } else if (decision.kind === 'defer') {
        deferred = setTimeout(applyHeight, decision.retryInMs)
      }
    }
    const onMessage = (event: MessageEvent): void => {
      if (!frame || event.source !== frame.contentWindow) {
        return
      }
      const pong = readNativeChatVisualPong(event.data, built.channel)
      if (pong !== null) {
        if (pong === unansweredRef.current?.id) {
          clearTimeout(unansweredRef.current.timer)
          unansweredRef.current = null
        }
        return
      }
      const message = readNativeChatVisualFrameMessage(event.data, built.channel)
      if (!message) {
        return
      }
      if (message.kind === 'size') {
        latestReported = message.height
        if (!deferred) {
          applyHeight()
        }
        return
      }
      if (message.kind === 'reader-scroll') {
        onReaderGestureRef.current?.(
          message.input === 'wheel'
            ? { kind: 'wheel', deltaY: message.deltaY, zoom: false }
            : message.input === 'press'
              ? { kind: 'content-press' }
              : { kind: 'touch-drag' }
        )
        return
      }
      if (message.kind === 'reader-escape') {
        if (window.document.activeElement === frame) {
          askedRef.current.onEscape?.()
        }
        return
      }
      if (message.kind === 'open-image') {
        const pictures = imagesRef.current
        if (
          window.document.activeElement !== frame ||
          navigator.userActivation?.isActive !== true
        ) {
          return
        }
        if (pictures[message.image]) {
          setOpenImage(message.image)
        } else if (message.image === pictures.length) {
          askedRef.current.onEnlarge?.()
        }
        return
      }
      // Require recent input in this focused frame; this blocks load-time opens but cannot prove the gesture named this link.
      // When isolated, restrict opens to static <a href> URLs from the pre-inlining HTML to prevent forged dynamic URLs
      // (static-anchor selection still requires a user gesture and opens a visible system browser tab).
      if (!allowExternalOriginsRef.current && !staticLinksRef.current?.has(message.url)) {
        return
      }
      const now = performance.now()
      if (
        window.document.activeElement !== frame ||
        navigator.userActivation?.isActive !== true ||
        now - lastLinkAt < LINK_COOLDOWN_MS
      ) {
        return
      }
      lastLinkAt = now
      const { onLinkInApp: leave } = askedRef.current
      if (openAppHttpLink(message.url, { leavesDialog: leave !== undefined }) === 'orca-browser') {
        leave?.()
      }
    }
    window.addEventListener('message', onMessage)
    return () => {
      window.removeEventListener('message', onMessage)
      if (deferred) {
        clearTimeout(deferred)
      }
    }
  }, [built.channel])

  // A frame rebuilt for a new revision, hidden, or unmounted owes no answer.
  useEffect(
    () => () => {
      if (unansweredRef.current) {
        clearTimeout(unansweredRef.current.timer)
        unansweredRef.current = null
      }
    },
    [built.channel]
  )

  useEffect(() => {
    if (loadsRef.current > 0) {
      frameRef.current?.contentWindow?.postMessage(
        nativeChatVisualThemeMessage(theme, built.channel),
        '*'
      )
    }
  }, [built.channel, theme])

  return (
    <div
      className="w-full"
      style={{ height }}
      data-native-chat-visual-loading={measuredHeight === undefined ? '' : undefined}
    >
      <iframe
        key={built.channel}
        ref={frameRef}
        name={`${NATIVE_CHAT_VISUAL_FRAME_NAME_PREFIX}${built.channel}`}
        title={title}
        srcDoc={built.srcDoc}
        // Never allow-same-origin: the opaque origin keeps the page away from Orca's own.
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        className="block size-full border-0 bg-transparent"
        style={{
          height: measuredHeight === undefined ? NATIVE_CHAT_VISUAL_RESERVED_HEIGHT : undefined,
          colorScheme: theme.colorScheme,
          pointerEvents: dragPassthrough ? 'none' : undefined
        }}
        onLoad={(event) => {
          loadsRef.current += 1
          const frameWindow = event.currentTarget.contentWindow
          if (loadsRef.current > 1) {
            // A tripwire for a frame gone blank or to another page (WebKit also loads on `#x`).
            if (unansweredRef.current) {
              clearTimeout(unansweredRef.current.timer)
            }
            unansweredRef.current = {
              id: loadsRef.current,
              timer: setTimeout(onRetired, NATIVE_CHAT_VISUAL_PONG_TIMEOUT_MS)
            }
            frameWindow?.postMessage(
              nativeChatVisualPingMessage(loadsRef.current, built.channel),
              '*'
            )
          }
          // Covers a theme change that landed while the page loaded.
          frameWindow?.postMessage(
            nativeChatVisualThemeMessage(themeRef.current, built.channel),
            '*'
          )
        }}
      />
      <NativeChatVisualImageDialog images={images} index={openImage} onIndexChange={setOpenImage} />
    </div>
  )
}
