import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { Check, Play } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { runInTerminalPanel, type RunResult } from './run-in-terminal-panel'
import {
  namesHomeFolder,
  readShellBlock,
  type ShellBlockCommand,
  type ShellBlockRefusal
} from './shell-block-command'
import { useNativeChatRunScope, type NativeChatRunScope } from './native-chat-run-scope'
import type { ShellDanger } from './shell-command-dangers'

const SENT_MS = 1_500
/** Some eight lines: in a higher block the one command is easily passed over between notes. */
const HIGH_BLOCK = 180
const DESTROYS: ReadonlySet<ShellDanger> = new Set(['deletes', 'disk', 'git', 'data'])

function refusalText(reason: ShellBlockRefusal, t: Translate): string {
  switch (reason) {
    case 'hidden-signs':
      return t(
        'components.native-chat.run.hiddenSigns',
        'Does not run: it holds signs you cannot see'
      )
    case 'has-output':
      return t(
        'components.native-chat.run.hasOutput',
        'Does not run: the answer of the shell stands in it too'
      )
    case 'unfinished':
      return t('components.native-chat.run.unfinished', 'Does not run: the command is not finished')
    case 'too-long':
      return t('components.native-chat.run.tooLong', 'Does not run: too long to read here')
  }
}

function dangerText(danger: ShellDanger, t: Translate): string {
  switch (danger) {
    case 'admin':
      return t('components.native-chat.run.danger.admin', 'Runs as administrator.')
    case 'deletes':
      return t('components.native-chat.run.danger.deletes', 'Deletes files, without a trash.')
    case 'unseen-code':
      return t(
        'components.native-chat.run.danger.unseenCode',
        'Runs code that does not stand here.'
      )
    case 'disk':
      return t('components.native-chat.run.danger.disk', 'Writes to a disk.')
    case 'git':
      return t('components.native-chat.run.danger.git', 'Can throw away work in git.')
    case 'rights':
      return t('components.native-chat.run.danger.rights', 'Changes who may use files.')
    case 'stops':
      return t('components.native-chat.run.danger.stops', 'Stops programs or the computer.')
    case 'settings':
      return t('components.native-chat.run.danger.settings', 'Changes settings of the computer.')
    case 'data':
      return t('components.native-chat.run.danger.data', 'Can delete data or services.')
    case 'sends':
      return t('components.native-chat.run.danger.sends', 'Sends or publishes something.')
    case 'lookalike':
      return t(
        'components.native-chat.run.danger.lookalike',
        'Holds signs that can pass for other letters.'
      )
    case 'history':
      return t(
        'components.native-chat.run.danger.history',
        'The shell can put an older command where “!” stands.'
      )
    case 'later':
      return t(
        'components.native-chat.run.danger.later',
        'Changes what later commands in this terminal do.'
      )
  }
}

function tellResult(
  result: RunResult,
  command: Exclude<ShellBlockCommand, { kind: 'refused' }>,
  t: Translate
): void {
  switch (result) {
    case 'sent':
      if (command.kind === 'fill-in') {
        toast.info(
          t(
            'components.native-chat.run.fillIn',
            'Not run yet. Fill in {{placeholder}} in the terminal, then press Enter.',
            { placeholder: command.placeholder }
          )
        )
      }
      return
    case 'no-folder':
      toast.error(
        t('components.native-chat.run.noFolder', 'Not run: the folder of this chat is not there.')
      )
      return
    case 'not-ready':
      toast.error(
        t('components.native-chat.run.notReady', 'Not run: the terminal is still busy starting.')
      )
      return
    case 'no-paste':
      toast.error(
        t(
          'components.native-chat.run.noPaste',
          'Not run: this shell would take the lines one by one. Copy them instead.'
        )
      )
      return
    case 'no-terminal':
    case 'not-sent':
      toast.error(t('components.native-chat.run.failed', 'Not run: no terminal could be opened.'))
  }
}

/** Whether a part of the drawn code is cut off at the side, scrolled out of the chat, or lost in a high block. */
function notReadAtAGlance(code: HTMLElement): boolean {
  const { top, bottom, height } = code.getBoundingClientRect()
  if (code.scrollWidth > code.clientWidth + 1 || height > HIGH_BLOCK) {
    return true
  }
  const padding = Number.parseFloat(getComputedStyle(code).paddingBottom) || 0
  for (let around = code.parentElement; around; around = around.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(around).overflowY)) {
      const view = around.getBoundingClientRect()
      return top < view.top - 1 || bottom - padding > view.bottom + 1
    }
  }
  return false
}

type Asked = { command: Extract<ShellBlockCommand, { kind: 'run' }>; scope: NativeChatRunScope }

/** Runs a shell block of an answer in the Terminal panel. Only a press on it, or on Run in its popover, starts something. */
export function NativeChatRunButton({
  code,
  block
}: {
  code: string
  /** The drawn code, to see whether a part of it is out of sight. */
  block: RefObject<HTMLElement | null>
}): React.JSX.Element | null {
  const scope = useNativeChatRunScope()
  const command = scope ? readShellBlock(code) : null
  return scope && command ? <RunButton scope={scope} command={command} block={block} /> : null
}

function RunButton({
  scope,
  command,
  block
}: {
  scope: NativeChatRunScope
  command: ShellBlockCommand
  block: RefObject<HTMLElement | null>
}): React.JSX.Element {
  const t = useTranslate()
  const [asked, setAsked] = useState<Asked | null>(null)
  // What was read is what runs: when the answer, the computer or the folder changes, the question goes.
  const asking =
    asked !== null &&
    command.kind === 'run' &&
    asked.command.text === command.text &&
    asked.scope.environmentId === scope.environmentId &&
    asked.scope.folder === scope.folder
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const shown = useRef(true)
  const pressed = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    shown.current = true
    return () => {
      shown.current = false
    }
  }, [])
  useEffect(() => {
    if (state !== 'sent') {
      return
    }
    const timer = window.setTimeout(() => setState('idle'), SENT_MS)
    return () => window.clearTimeout(timer)
  }, [state])

  const { computer } = scope
  const run = computer
    ? t('components.native-chat.run.runOn', 'Run on {{computer}}', { computer })
    : t('components.native-chat.run.run', 'Run')
  const held =
    command.kind === 'refused'
      ? refusalText(command.reason, t)
      : scope.away
        ? t('components.native-chat.run.away', '{{computer}} cannot be reached now', { computer })
        : null
  const label =
    held ?? (state === 'sent' ? t('components.native-chat.run.sent', 'Sent to the terminal') : run)

  const send = async (): Promise<void> => {
    if (command.kind === 'refused' || state === 'sending') {
      return
    }
    setAsked(null)
    setState('sending')
    const result = await runInTerminalPanel(scope, command.text, { enter: command.kind === 'run' })
    if (shown.current) {
      setState(result === 'sent' ? 'sent' : 'idle')
    }
    tellResult(result, command, t)
  }
  const press = (): void => {
    if (held !== null || state === 'sending') {
      return
    }
    const code = block.current
    const unread = code !== null && notReadAtAGlance(code)
    const ownHome = ownHomeNamed(scope, command)
    if (command.kind === 'run' && (command.asks || unread || ownHome !== null)) {
      setAsked({ command, scope })
      return
    }
    void send()
  }

  const button = (
    <button
      ref={pressed}
      type="button"
      onClick={press}
      aria-label={label}
      aria-disabled={held !== null || state === 'sending' || undefined}
      title={label}
      data-native-chat-find-skip
      className={cn(
        'flex h-6 min-w-6 items-center justify-center gap-1 rounded-md font-sans text-xs text-chat-foreground-faint transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        computer && 'px-1.5',
        held === null ? 'hover:bg-accent hover:text-accent-foreground' : 'opacity-50',
        asking && 'bg-accent text-accent-foreground'
      )}
    >
      {state === 'sent' ? (
        <Check className="size-3.5 shrink-0" />
      ) : (
        <Play className="size-3.5 shrink-0" />
      )}
      {computer ? <span className="max-w-40 truncate">{run}</span> : null}
    </button>
  )
  return (
    <Popover open={asking} onOpenChange={(open) => !open && setAsked(null)}>
      <PopoverAnchor asChild>{button}</PopoverAnchor>
      {asking ? (
        <RunQuestion
          scope={asked.scope}
          command={asked.command}
          button={pressed}
          onCancel={() => setAsked(null)}
          onRun={() => void send()}
        />
      ) : null}
    </Popover>
  )
}

/** Bloom's own home folder, when the command names "~" and that is not the one of the Mac's Terminal. */
function ownHomeNamed(scope: NativeChatRunScope, command: ShellBlockCommand): string | null {
  return scope.environmentId === null && command.kind === 'run' && namesHomeFolder(command.text)
    ? (window.api.platform.get().ownHome ?? null)
    : null
}

function RunQuestion({
  scope,
  command,
  button,
  onCancel,
  onRun
}: {
  scope: NativeChatRunScope
  command: Extract<ShellBlockCommand, { kind: 'run' }>
  button: RefObject<HTMLButtonElement | null>
  onCancel: () => void
  onRun: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const titleId = useId()
  const textId = useId()
  const cancel = useRef<HTMLButtonElement>(null)
  const ran = useRef(false)
  const shownText = useRef<HTMLPreElement>(null)
  const [scrolls, setScrolls] = useState(false)
  useEffect(() => {
    const pre = shownText.current
    if (!pre) {
      return
    }
    const observer = new ResizeObserver(() => setScrolls(pre.scrollHeight > pre.clientHeight + 1))
    observer.observe(pre)
    return () => observer.disconnect()
  }, [])
  const { computer, folder } = scope
  const ownHome = ownHomeNamed(scope, command)
  return (
    <PopoverContent
      side="bottom"
      align="end"
      sideOffset={6}
      collisionPadding={8}
      aria-labelledby={titleId}
      aria-describedby={textId}
      className="flex max-h-(--radix-popover-content-available-height) w-72 max-w-[calc(100vw-1rem)] flex-col gap-3 p-3"
      onCloseAutoFocus={(event) => {
        // After Run the keyboard is for the terminal.
        event.preventDefault()
        if (
          !ran.current &&
          !document.activeElement?.matches('input, textarea, [contenteditable]')
        ) {
          button.current?.focus({ preventScroll: true })
        }
      }}
      onOpenAutoFocus={(event) => {
        event.preventDefault()
        cancel.current?.focus()
      }}
    >
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className="text-sm leading-snug font-semibold wrap-anywhere">
          {computer
            ? t('components.native-chat.run.askOn', 'Run this on {{computer}}?', { computer })
            : t('components.native-chat.run.ask', 'Run this on this computer?')}
        </h2>
        <p className="text-xs text-muted-foreground wrap-anywhere">
          {t('components.native-chat.run.inFolder', 'In {{folder}}', { folder })}
        </p>
      </div>
      <pre
        ref={shownText}
        id={textId}
        tabIndex={0}
        className="scrollbar-sleek m-0 max-h-60 min-h-9 overflow-y-auto rounded-md border border-chat-code-border bg-chat-code-surface p-2 font-mono text-xs leading-relaxed whitespace-pre-wrap text-chat-code-foreground wrap-anywhere focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {command.text}
      </pre>
      {scrolls ? (
        <p className="text-xs text-muted-foreground">
          {t('components.native-chat.run.scrolls', '{{count}} lines. Scroll to read them all.', {
            count: command.text.split('\n').length,
            defaultValue_one: 'Scroll to read it all.'
          })}
        </p>
      ) : null}
      {command.dangers.length > 0 || ownHome ? (
        <ul className="flex flex-col gap-1 text-xs wrap-anywhere">
          {command.dangers.map((danger) => (
            <li key={danger}>{dangerText(danger, t)}</li>
          ))}
          {ownHome ? (
            <li>
              {t(
                'components.native-chat.run.ownHome',
                '“~” is Bloom’s own home folder here, not the one in the Mac’s Terminal: {{home}}',
                { home: ownHome }
              )}
            </li>
          ) : null}
        </ul>
      ) : null}
      <div className="flex items-center justify-end gap-2">
        <Button ref={cancel} type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t('auto.components.confirmation.dialog.56f5c60e0c', 'Cancel')}
        </Button>
        <Button
          type="button"
          variant={
            command.dangers.some((danger) => DESTROYS.has(danger)) ? 'destructive' : 'default'
          }
          size="sm"
          onClick={() => {
            ran.current = true
            onRun()
          }}
        >
          {t('components.native-chat.run.run', 'Run')}
        </Button>
      </div>
    </PopoverContent>
  )
}
