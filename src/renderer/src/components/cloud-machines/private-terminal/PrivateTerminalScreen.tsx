// The screen of the private terminal. Its text lives in this xterm and nowhere else, and goes with it.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { Terminal } from '@xterm/xterm'
import { resolveStandaloneTerminalColors } from '@/components/standalone-terminal/rendering/standalone-terminal-colors'
import {
  buildPreviewAppearanceOptions,
  buildPreviewTerminalOptions
} from '@/components/standalone-terminal/rendering/preview-terminal-options'
import { openStandaloneTerminal } from '@/components/standalone-terminal/open-standalone-terminal'
import { useForcedColorsPalette } from '@/hooks/theme/use-forced-colors-palette'
import { useSystemPrefersDark } from '@/hooks/theme/use-system-prefers-dark'
import { useEffectiveMacOptionAsAlt } from '@/lib/keyboard-layout/use-effective-mac-option-as-alt'
import { StableCellFitAddon } from '@/lib/pane-manager/terminal-fit/terminal-stable-cell-fit-addon'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { errorMessage } from '#shared/errors/error-message'
import { TerminalKittyKeyboardModeTracker } from '#shared/terminal/protocol/input-modes/terminal-kitty-keyboard-mode-tracker'
import {
  CLAUDE_TOKEN_COMMANDS,
  PRIVATE_TERMINAL_COLUMNS,
  type ClaudeTokenStep,
  type PrivateTerminalEvent
} from '#shared/cloud-machines/private-terminal'
import {
  privateCommandEnded,
  usePrivateTerminal,
  whenPrivateTerminalCloses
} from './private-terminal'

const LARGEST_LETTERS = 12
const SCROLLBAR_ROOM = 24
const SCROLLBACK_ROWS = 1_000

function useLook() {
  const settings = useAppStoreKey('settings')
  const systemPrefersDark = useSystemPrefersDark()
  const forcedColors = useForcedColorsPalette()
  const macOptionAsAlt = useEffectiveMacOptionAsAlt(settings?.terminalMacOptionAsAlt)
  return useMemo(
    () => ({
      settings,
      macOptionAsAlt,
      colors: resolveStandaloneTerminalColors(settings, systemPrefersDark, forcedColors)
    }),
    [settings, systemPrefersDark, forcedColors, macOptionAsAlt]
  )
}
type Look = ReturnType<typeof useLook>

const letters = (look: Look): number =>
  Math.min(LARGEST_LETTERS, look.settings?.terminalFontSize ?? LARGEST_LETTERS)

type Screen = {
  element: HTMLDivElement
  terminal: Terminal
  look: { now: Look }
  fit: (box: HTMLElement) => void
  start: (run: number, step: ClaudeTokenStep) => void
  dispose: () => void
}
let screen: Screen | null = null

whenPrivateTerminalCloses(() => {
  screen?.dispose()
  screen = null
})

function openScreen(box: HTMLElement, first: Look): Screen | null {
  const api = window.api.privateTerminal
  if (!api) {
    return null
  }
  const look = { now: first }
  const element = document.createElement('div')
  element.style.height = '100%'
  box.append(element)
  let id: string | null = null
  const standalone = openStandaloneTerminal({
    container: element,
    options: {
      ...buildPreviewTerminalOptions({
        settings: first.settings,
        terminalInput: null,
        macOptionIsMeta: first.macOptionAsAlt === 'true',
        theme: first.colors.theme,
        appearance: first.colors.appearance,
        cols: PRIVATE_TERMINAL_COLUMNS,
        rows: 12,
        scrollback: SCROLLBACK_ROWS
      }),
      fontSize: letters(first)
    },
    kittyKeyboardModes: new TerminalKittyKeyboardModeTracker({ kittyKeyboard: true }),
    sessionKey: 'private-terminal',
    sendInput: (data) => {
      if (!id) {
        return false
      }
      void api.write({ id, data })
      return true
    },
    answersQueries: true,
    getSettings: () => look.now.settings,
    getMacOptionAsAlt: () => look.now.macOptionAsAlt,
    getTerminalInput: () => null
  })
  if (!standalone) {
    element.remove()
    return null
  }
  const { terminal } = standalone
  const fitting = new StableCellFitAddon()
  terminal.loadAddon(fitting)
  terminal.onResize(({ cols, rows }) => {
    if (id) {
      void api.resize({ id, cols, rows })
    }
  })

  let started = 0
  let handle: ((event: PrivateTerminalEvent) => void) | null = null
  const stopListening = api.onEvent((event) => handle?.(event))
  const start = (run: number, step: ClaudeTokenStep): void => {
    if (run === started) {
      return
    }
    started = run
    id = null
    // What came before the answer to `run` waits for its id.
    const early: PrivateTerminalEvent[] = []
    handle = (event) => void early.push(event)
    const show = (event: PrivateTerminalEvent): void => {
      if (event.id !== id) {
        return
      }
      if (event.kind === 'data') {
        standalone.write(event.data, { live: true })
      } else {
        id = null
        privateCommandEnded(run, event.well)
      }
    }
    standalone.write(
      `${terminal.buffer.active.length > terminal.rows || terminal.buffer.active.cursorY > 0 ? '\r\n' : ''}\x1b[2m$ ${CLAUDE_TOKEN_COMMANDS[step]}\x1b[0m\r\n`,
      { live: true }
    )
    terminal.focus()
    api
      .run({ step, cols: terminal.cols, rows: terminal.rows })
      .then((answer) => {
        if (run !== started) {
          return
        }
        if (!answer.ok) {
          privateCommandEnded(run, false, answer.why)
          return
        }
        id = answer.id
        handle = show
        early.forEach(show)
      })
      .catch((error: unknown) => privateCommandEnded(run, false, errorMessage(error)))
  }

  return {
    element,
    terminal,
    look,
    start,
    fit: (into) => {
      if (into.offsetWidth === 0 || into.offsetHeight === 0) {
        return
      }
      element.style.width = '100%'
      const room = fitting.proposeDimensions()
      if (!room) {
        return
      }
      terminal.resize(Math.max(room.cols, PRIVATE_TERMINAL_COLUMNS), room.rows)
      if (room.cols < PRIVATE_TERMINAL_COLUMNS) {
        const grid = element.querySelector<HTMLElement>('.xterm-screen')
        element.style.width = `${(grid?.offsetWidth ?? 0) + SCROLLBAR_ROOM}px`
      }
    },
    dispose: () => {
      stopListening()
      standalone.dispose()
      element.remove()
    }
  }
}

export default function PrivateTerminalScreen(): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const look = useLook()
  const firstLook = useRef(look)
  const { run, step } = usePrivateTerminal()

  useLayoutEffect(() => {
    const into = box.current
    if (!into) {
      return
    }
    const shown = screen ?? openScreen(into, firstLook.current)
    screen = shown
    if (!shown) {
      return
    }
    into.append(shown.element)
    shown.fit(into)
    const sizes = new ResizeObserver(() => shown.fit(into))
    sizes.observe(into)
    return () => {
      sizes.disconnect()
      shown.element.remove()
    }
  }, [])

  useEffect(() => {
    if (screen) {
      screen.start(run, step)
    } else {
      privateCommandEnded(run, false)
    }
  }, [run, step])

  useEffect(() => {
    if (screen) {
      screen.look.now = look
      Object.assign(screen.terminal.options, {
        ...buildPreviewAppearanceOptions(
          look.settings,
          look.macOptionAsAlt === 'true',
          look.colors.appearance.forcedColors
        ),
        fontSize: letters(look),
        theme: look.colors.theme ?? undefined,
        minimumContrastRatio: look.colors.minimumContrastRatio
      })
    }
  }, [look])

  return (
    <div
      ref={box}
      className="scrollbar-sleek size-full overflow-x-auto overflow-y-hidden px-3 py-2"
      style={{ backgroundColor: look.colors.theme?.background }}
    />
  )
}
