import { useContext, useEffect, useRef, useState } from 'react'
import './native-chat-find.css'
import { ChevronDown, ChevronUp, UserRound, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ImeInput } from '@/lib/text-input/ime/ime-text-field'
import { useTranslate } from '@/i18n/use-translate'
import { useOptionalShortcutLabel } from '@/lib/keyboard/useShortcutLabel'
import type { NativeChatFind } from './use-native-chat-find'
import { useNativeChatHostFind } from './use-native-chat-host-find'
import { NativeChatHostFindContext } from './native-chat-host-find'
import { nativeChatFindQuery } from './native-chat-find-query'

export function NativeChatFindBar({
  find,
  isVisible
}: {
  find: NativeChatFind
  isVisible: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const {
    query,
    setQuery,
    mine,
    setMine,
    close,
    rootRef,
    barRef,
    inputRef,
    takeOpenFocus,
    revealMatch
  } = find
  const searchQuery = nativeChatFindQuery(query)
  const host = useContext(NativeChatHostFindContext)
  // Local Find keeps the reader in place when opened with a retained query.
  const [initialQuery] = useState(() => (host && find.isOpenedHere?.() ? null : searchQuery))
  const { matchCount, activeIndex, step, incomplete, searching, elsewhere } = useNativeChatHostFind(
    {
      host,
      revealRow: find.revealRow,
      rootRef,
      barRef,
      query: searchQuery,
      mine,
      isVisible,
      revealMatch,
      restoredQuery: initialQuery
    }
  )

  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) {
      return
    }
    opened.current = true
    if (!takeOpenFocus()) {
      return
    }
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [inputRef, takeOpenFocus])

  const status = incomplete
    ? t('components.native-chat.find.incomplete', 'Chat search incomplete')
    : searchQuery && matchCount === 0 && elsewhere === 0
      ? searching
        ? null
        : t('components.native-chat.find.noResults', 'No results')
      : `${activeIndex + 1}/${matchCount}`
  const previousLabel = t('components.native-chat.find.previousMatch', 'Previous match')
  const nextLabel = t('components.native-chat.find.nextMatch', 'Next match')
  const closeLabel = t('components.native-chat.find.close', 'Close')
  const mineLabel = t('components.native-chat.find.onlyMine', 'Only my messages')
  const mineShortcut = useOptionalShortcutLabel('chat.findMine')
  const fieldLabel = mine
    ? t('components.native-chat.find.labelMine', 'Find in my messages')
    : t('components.native-chat.find.label', 'Find in chat')
  const nothingOwn = searchQuery.length > 0 && matchCount === 0 && elsewhere > 0

  return (
    <div
      ref={barRef}
      role="search"
      // The chat sends clicks on its plain surface to the composer; the bar's are its own.
      data-native-chat-typing-redirect-ignore="true"
      data-native-chat-find-bar="true"
      className="absolute top-[calc(var(--native-chat-find-top-inset,0px)+var(--spacing)*2)] right-4 z-20 flex w-85 max-w-[calc(100%-2rem)] flex-wrap items-center gap-1 rounded-lg border border-border bg-popover/95 px-2 py-1 text-popover-foreground shadow-floating backdrop-blur-sm"
      onMouseDown={(event) => {
        // A press on the count or padding keeps typing in the find input.
        if (!(event.target instanceof Element) || !event.target.closest('button, input')) {
          event.preventDefault()
          inputRef.current?.focus()
        }
      }}
      onKeyDown={(event) => {
        // Buttons keep their own Enter (Previous, Close); only the input steps.
        if (event.key === 'Enter' && event.target === inputRef.current) {
          event.preventDefault()
          step(event.shiftKey ? -1 : 1)
        }
      }}
    >
      <ImeInput
        ref={inputRef}
        type="text"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={fieldLabel}
        aria-label={fieldLabel}
        className="min-w-0 flex-[1_1_4.5rem] border-none bg-transparent text-sm text-popover-foreground outline-none placeholder:text-muted-foreground"
      />
      <div className="ml-auto flex max-w-full shrink-0 items-center gap-1">
        <Button
          type="button"
          variant="ghost-toggle"
          size={mine ? 'xs' : 'icon-xs'}
          aria-pressed={mine}
          onClick={() => setMine(!mine)}
          className="shrink-0"
          title={mineShortcut ? `${mineLabel} (${mineShortcut})` : mineLabel}
          aria-label={mineLabel}
        >
          <UserRound size={14} />
          {mine ? t('components.native-chat.find.mine', 'Mine') : null}
        </Button>
        <span
          aria-live="polite"
          className="max-w-[55%] shrink-0 px-1 text-xs tabular-nums text-muted-foreground"
        >
          {status}
        </span>
        <div className="mx-0.5 h-4 w-px bg-border" />
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => step(-1)}
          disabled={matchCount === 0}
          className="shrink-0"
          title={previousLabel}
          aria-label={previousLabel}
        >
          <ChevronUp size={14} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => step(1)}
          disabled={matchCount === 0}
          className="shrink-0"
          title={nextLabel}
          aria-label={nextLabel}
        >
          <ChevronDown size={14} />
        </Button>
        <div className="mx-0.5 h-4 w-px bg-border" />
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={close}
          className="shrink-0"
          title={closeLabel}
          aria-label={closeLabel}
        >
          <X size={14} />
        </Button>
      </div>
      {nothingOwn ? (
        <div className="flex basis-full flex-wrap items-center justify-between gap-x-2 border-t border-border pt-1 text-xs text-muted-foreground">
          <span role="status">
            {t('components.native-chat.find.noneOfMine', 'Nothing in your messages')}
          </span>
          <Button
            type="button"
            variant="link"
            size="inlineText"
            onClick={() => {
              setMine(false)
              inputRef.current?.focus()
            }}
          >
            {t('components.native-chat.find.wholeChat', 'Whole chat ({{count}})', {
              count: elsewhere
            })}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
