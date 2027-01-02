import { useEffect, useRef, useState } from 'react'
import { Settings2 } from 'lucide-react'
import { focusCareMenu } from '@/components/care-dial/care-dial-focus'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { appStoreActions } from '@/store/actions'

/**
 * The chat's model menu: steps beside the models, what is on under both, and a row at the button.
 * One column where the chat is narrow or the agent has no steps. The box keeps its width, and the
 * makers stand at its left edge in the row that stays put, so they never leave the pointer.
 */
export function ModelMenuFrame({
  agent,
  steps,
  models,
  tune,
  tuneRef,
  notes,
  signs,
  name,
  search,
  searching,
  hasOptions,
  onClose
}: {
  /** Whose models these are. */
  agent: string
  steps: React.ReactNode
  models: React.ReactNode
  tune?: React.ReactNode
  /** For what the agent's own pane puts there. */
  tuneRef?: React.Ref<HTMLDivElement>
  notes?: React.ReactNode
  signs: React.ReactNode
  name: string
  search: React.ReactNode
  /** Results take the whole menu. */
  searching: boolean
  /** The Team page sets the steps, where the host has them. */
  hasOptions: boolean
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [typing, setTyping] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  // The step or search that had the keyboard goes with its agent; the menu keeps it.
  useEffect(() => {
    const menu = body.current?.closest<HTMLElement>('[role="dialog"]')
    if (!menu || document.activeElement !== document.body || focusCareMenu(menu)) {
      return
    }
    // The search of another agent comes once its setup is read.
    const arrives = new MutationObserver(() => {
      if (document.activeElement !== document.body || focusCareMenu(menu)) {
        arrives.disconnect()
      }
    })
    arrives.observe(menu, { childList: true, subtree: true })
    return () => arrives.disconnect()
  }, [agent])
  const options = t('careDial.options', 'Options')
  const beside = Boolean(steps) && !searching
  return (
    <>
      <div
        ref={body}
        className="scrollbar-sleek flex min-h-0 flex-col overflow-x-hidden overflow-y-auto"
      >
        <div
          data-menu-columns={beside}
          className={cn(
            'group/columns flex shrink-0 flex-col',
            beside && '@xl/menu:grid @xl/menu:grid-cols-[17rem_minmax(0,1fr)]'
          )}
        >
          {steps ? <div className={cn('min-w-0', searching && 'hidden')}>{steps}</div> : null}
          <div
            // The step says what is on; the list marks a row once the keyboard or pointer is there.
            data-quiet={beside && !typing}
            className="order-2 flex min-w-0 flex-col data-[quiet=true]:[&_[cmdk-item][data-current=true]:not(:hover)]:bg-transparent! @xl/menu:group-data-[menu-columns=true]/columns:order-none"
          >
            {models}
          </div>
          <div
            ref={tuneRef}
            className={cn(
              'order-1 min-w-0 border-b border-border empty:hidden @xl/menu:group-data-[menu-columns=true]/columns:order-none @xl/menu:group-data-[menu-columns=true]/columns:col-span-2 @xl/menu:group-data-[menu-columns=true]/columns:border-t @xl/menu:group-data-[menu-columns=true]/columns:border-b-0',
              searching && 'hidden'
            )}
          >
            {tune}
          </div>
        </div>
        {notes}
      </div>
      <div
        data-menu-bar=""
        // Nearest the button, also where the menu opens under it: that edge stays when its height changes.
        className="grid h-10 shrink-0 grid-cols-[minmax(0,auto)_minmax(7.5rem,1fr)] items-center border-t border-border bg-foreground/3 group-data-[side=bottom]/menu:order-first group-data-[side=bottom]/menu:border-t-0 group-data-[side=bottom]/menu:border-b @xl/menu:grid-cols-[17rem_minmax(0,1fr)]"
      >
        <div className="flex min-w-0 items-center gap-1.5 pl-1.5">
          {signs}
          <span
            className={cn(
              'truncate text-xs font-medium',
              signs ? 'w-15 shrink-0 @xl/menu:w-24' : 'pl-1.5'
            )}
            title={name}
          >
            {name}
          </span>
        </div>
        <div className="flex min-w-0 items-center gap-1 px-1.5">
          <div
            className="min-w-0 flex-1"
            onFocus={() => setTyping(true)}
            onBlur={() => setTyping(false)}
          >
            {search}
          </div>
          {hasOptions ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost-muted-inset"
                  size="icon-xs"
                  aria-label={options}
                  onClick={() => {
                    onClose()
                    appStoreActions.openTeamPage()
                  }}
                >
                  <Settings2 className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={4}>
                {options}
              </TooltipContent>
            </Tooltip>
          ) : null}
        </div>
      </div>
    </>
  )
}
