import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject
} from 'react'
import { flushSync } from 'react-dom'
import {
  LazyBotCreationDialog,
  LazyBotGroupMembersDialog
} from '@/components/bots/create/lazy-bot-dialogs'
import { BotFolderProvider } from '@/components/bots/folders/BotFolderProvider'
import { useBotWindowScopedLists } from '@/components/bots/hosts/bot-window-scope'
import { useReviewFolder } from '@/components/bots/sharing/use-review-folder'
import { BotSidebarSearchHost } from '@/components/bots/sidebar/BotSidebarSearch'
import { useRenamedRow } from '@/components/bots/sidebar/main-bots/use-renamed-row'
import { useBotSidebarList } from '@/components/bots/sidebar/use-bot-sidebar-list'
import { useBotSidebarSearch } from '@/components/bots/sidebar/use-bot-sidebar-search'
import { useSidebarBotCreation } from '@/components/bots/sidebar/use-sidebar-bot-creation'
import { useBotsEnabled } from '@/lib/bot-catalog'
import { selectActiveBotGroupRoomId } from '@/lib/bot-group-catalog'
import { useKnownNoBot } from '@/lib/bot-known-no-bot'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { useShallow } from '@/store/shallow'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { findBotGroupRoom, type BotGroup } from '#shared/bots/groups/bot-group'
import { BOTS_GROUP_KEY } from '#shared/sidebar-list/sections/group-keys'
import { sidebarSectionVisibility } from '../sidebar-section-visibility'
import { selectSidebarCycleOrigin } from '../worktree-list/navigation/sidebar-keyboard-cycle-state'
import type { BloodMenuSubject } from './BloodMenu'
import type { BloodLook } from './blood-look'
import type { BloodControl } from './blood-paint'
import { BLOOD_TOLD, type BloodTold } from './blood-surface'
import { BloodBotRow } from './BloodBotRow'
import { NO_BOT_ROWS, type BloodBotRows } from './bot-facts-feed'
import { spotKey } from './bot-list-offset'
import { notSelected } from './bot-not-selected'
import { BotDragList, type BotDragListHandle } from './BotDragList'
import type { GuestPlace } from './BotGuest'
import { BotGuests, type BotGuestsHandle, type GuestId } from './BotGuests'
import { BotRowsFacts, isActiveBotRow } from './BotRowsFacts'
import { BotListHeld } from './BotListFacts'
import { findBotSpot, useBotInView, useUnfoldedFolder } from './use-bot-in-view'
import { useBotListHeld } from './use-bot-list-held'
import { useBotPress, type BotPress } from './use-bot-press'
import { useBotRows } from './use-bot-rows'
import { useBotScroll } from './use-bot-scroll'
import { useBotFolderActions, usePinKeys, type BotFolderActions } from './use-pin-keys'

export type BloodBotsHandle = {
  menuOf: (told: BloodTold) => BloodMenuSubject | null
  /** What names the bot or line there, also once its row has moved. */
  nameOf: (control: BloodControl) => string | null
  /** Makes Orca's own row where Blood drew it, and gives what opens its card. */
  cardTrigger: (control: BloodControl) => Element | null
  /** The pointer or the focus left a row. */
  left: () => void
  /** Has Orca's own list take over once this press moves. */
  grab: (control: BloodControl, press: GrabPoint) => void
  /** Moves the pin whose button has the focus. */
  pinKey: (row: BloodControl['row'], event: KeyboardEvent) => void
  /** Whether the click was for a bot. */
  answer: (told: BloodTold) => boolean
}

type GrabPoint = Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerId' | 'pointerType'>

const ORIGIN_FIELDS = ['activeView', 'activeWorkspaceKey', 'activeWorktreeId'] as const
const nothing = (): void => {}
/** From the bots to the next header, blood/sidebar/sidebar.blood. */
const UNDER_BOTS = 21
const FIND_FIELD = 38
/** The button for a first bot, over folders that are left. */
const FIRST_BOT = 24
/** `mx-1` around a card. */
const CARD_MARGIN = 4
type Props = {
  ref: RefObject<BloodBotsHandle | null>
  controls: readonly BloodControl[]
  /** The pictures are painted in these colors. */
  look: BloodLook
  /** Holds the buttons that stand for what Blood draws. */
  mirror: HTMLElement | null
  names: { bots: string; sessions: string; threads: string; findBot: string }
  scrollRows: (y: number, by: number) => void
  onRows: (rows: BloodBotRows) => void
  /** A row is being dragged, or no longer. */
  onDrag: (dragging: boolean) => void
  /** Whether the pointer or the focus is on a bot's row. */
  isHeld: () => boolean
}

/** The Bots section for Blood; nothing runs while that section is off. */
export function BloodBots(props: Props): React.JSX.Element | null {
  const enabled = useBotsEnabled()
  const shown = useAppStoreKey(
    'settings',
    (settings) => sidebarSectionVisibility(settings, enabled).bots
  )
  const { onRows } = props
  useEffect(() => (shown ? () => onRows(NO_BOT_ROWS) : undefined), [shown, onRows])
  return shown ? <BotRows {...props} /> : null
}

/** Folders are made from the + menu, which stands outside their provider. */
function FolderActions({ ref }: { ref: RefObject<BotFolderActions | null> }): null {
  const actions = useBotFolderActions()
  useImperativeHandle(ref, () => actions)
  return null
}

/** Orca's bots for Blood: its own hooks say what each row says, and Blood alone draws the rows. */
function BotRows({
  ref,
  controls,
  look,
  mirror,
  names,
  scrollRows,
  onRows,
  onDrag,
  isHeld
}: Props): React.JSX.Element {
  /** Stands for the list where Orca's code brings a row into view. */
  const stand = useRef<HTMLDivElement>(null)
  const probe = useRef<HTMLSpanElement>(null)
  const guests = useRef<BotGuestsHandle | null>(null)
  const dragList = useRef<BotDragListHandle | null>(null)
  const open = useAppStoreKey('collapsedGroups', (groups) => !groups.has(BOTS_GROUP_KEY))
  const roomId = useAppStore(selectActiveBotGroupRoomId)
  const origin = useAppStoreFields(ORIGIN_FIELDS, selectSidebarCycleOrigin)
  const activeId = roomId === null ? origin : null
  const { allBots, bots, groups, savedEntries, allEntries, order } = useBotWindowScopedLists(false)
  const activeGroupId = roomId ? findBotGroupRoom(groups, roomId)?.group.id : null
  const search = useBotSidebarSearch({ listRef: stand, savedEntries, onOpenBot: nothing })
  const { focusRequest, buttonRef } = search
  const [renameId, setRenameId] = useState<string | null>(null)
  const [renamedId, setRenamedId] = useRenamedRow(search.open, roomId ?? origin)
  const list = useBotSidebarList(
    savedEntries,
    activeId,
    activeId,
    false,
    true,
    renameId ?? renamedId,
    focusRequest?.entryId
  )
  const { findable, rows, grouped, permissions, savedIds, pinned } = list
  const facts = useShallow((all: typeof list.facts) => all)(list.facts)
  const first = useKnownNoBot(savedEntries.length === 0)
  const [editingGroup, setEditingGroup] = useState<BotGroup | 'new' | null>(null)
  const creation = useSidebarBotCreation({ order, listRef: stand, setNewMenuOpen: nothing })

  useUnfoldedFolder(renameId ?? focusRequest?.entryId)
  const review = useReviewFolder(nothing)
  const reviews = useRef(review)
  useLayoutEffect(() => {
    reviews.current = review
  })
  const onReview = useCallback<typeof review>((...asked) => reviews.current(...asked), [])
  const folderMenu = useRef<BotFolderActions | null>(null)
  const find = !savedEntries.some(({ kind }) => kind === 'bot')
    ? 'never'
    : !search.open
      ? 'shut'
      : search.showingResults
        ? 'results'
        : 'field'
  const filtered = useAppStoreKey('botSidebarView', (view) => view.finishedWorkers !== 'all')
  const { book, shown, spots, lineKeys } = useBotRows({
    probe,
    list,
    look,
    open,
    first,
    find,
    filtered,
    onRows
  })

  const header = controls.find(({ name, row }) => !row && name === names.bots)
  const under =
    controls.find(({ name, row }) => !row && name === names.sessions) ??
    controls.find(({ name, row }) => !row && name === names.threads)
  const place = header &&
    under && {
      top: header.rect[1] + header.rect[3],
      height: Math.max(0, under.rect[1] - header.rect[1] - header.rect[3] - UNDER_BOTS)
    }
  const above = search.open ? FIND_FIELD : first && shown.length > 0 ? FIRST_BOT : 0
  const listTop = open && place && !search.showingResults ? place.top + above : undefined
  const listHeight = place ? place.height - above : 0

  const held = useBotListHeld({ mirror, controls, top: listTop, height: listHeight })

  const buttonOf = useCallback(
    (control: BloodControl | undefined): HTMLButtonElement | null =>
      (control && mirror?.querySelector(`[data-blood-control="${control.id}"]`)) ?? null,
    [mirror]
  )
  useLayoutEffect(() => {
    buttonRef.current = buttonOf(controls.find(({ name, row }) => !row && name === names.findBot))
  }, [buttonOf, buttonRef, controls, names.findBot])

  const { offsetNow, showRow } = useBotScroll({
    standRef: stand,
    shown,
    controls,
    spotsRef: spots,
    top: listTop,
    height: listHeight,
    scrollRows
  })
  const pinKey = usePinKeys({ actions: folderMenu, shown, controls, buttonOf, show: showRow })

  const controlOf = ({ kind, id }: GuestId): BloodControl | undefined => {
    const at =
      kind === 'bot' ? shown.findIndex((each) => each.id === id) : lineKeys.current.indexOf(id)
    return controls.find(({ row }) => row?.kind === kind && row.at === at)
  }
  const renameAt = renameId ? shown.findIndex(({ id }) => id === renameId) : -1
  // Just unfolded, the faces in the header may still be there.
  const drawn = controls.filter(
    ({ row, rect }) =>
      (row?.kind === 'bot' || row?.kind === 'line') &&
      listTop !== undefined &&
      rect[1] + rect[3] > listTop + 1
  )
  const renameShown =
    renameId && drawn.some(({ row }) => row?.kind === 'bot' && row.at === renameAt)
  const renaming = useMemo(
    () => (renameAt === -1 || renameShown ? null : { at: renameAt }),
    [renameAt, renameShown]
  )
  useBotInView({
    pick: focusRequest,
    renaming,
    drawn,
    top: search.open ? undefined : listTop,
    find: (id) => findBotSpot(id, shown, lineKeys.current, book),
    above: ({ kind, at }) => spots.current.get(spotKey(kind, at))?.top ?? 0,
    scrollRows,
    buttonOf
  })

  /** The row the pointer or the focus came to last. */
  const visited = useRef<string | null>(null)
  const placeOf = (who: GuestId): GuestPlace | null => {
    const control = controlOf(who)
    if (!control?.row) {
      return null
    }
    const [left, top, width, height] = control.rect
    if (!open) {
      // The faces in the folded header are smaller than their rows.
      return header
        ? { left: CARD_MARGIN, top, width: header.rect[2] - 2 * CARD_MARGIN, hidden: [0, 0] }
        : null
    }
    const whole = spots.current.get(spotKey(who.kind, control.row.at))?.height ?? height
    const over = listTop !== undefined && top <= listTop + 0.5 ? whole - height : 0
    const beside = book.actOf(who.id)?.hasCard && who.kind === 'line' ? CARD_MARGIN : 0
    return {
      left: left - beside,
      top: top - over,
      width: width + 2 * beside,
      hidden: [over, whole - height - over]
    }
  }

  const [lifted, setLifted] = useState<{ offset: number } | null>(null)
  const canReorder = open && !search.showingResults
  const press = useBotPress((from: BotPress, now) => {
    const offset = offsetNow()
    if (canReorder && offset !== null) {
      guests.current?.close()
      flushSync(() => setLifted({ offset }))
      dragList.current?.start(from, now)
    }
  })

  const botRow = (
    entry: (typeof rows)[number],
    more: Pick<
      React.ComponentProps<typeof BloodBotRow>,
      'index' | 'drag' | 'folderId' | 'rename' | 'compact'
    >
  ): React.JSX.Element => (
    <BloodBotRow
      entry={entry}
      list={list}
      allBots={allBots}
      isActive={isActiveBotRow(entry, activeId, activeGroupId)}
      onReview={review}
      onManageMembers={setEditingGroup}
      open={open}
      {...more}
    />
  )
  const guestRow = ({ kind, id }: GuestId): React.ReactNode => {
    if (kind === 'line') {
      const act = book.actOf(id)
      const behind = act?.entryId && findable.find((each) => each.id === act.entryId)
      const alone = { index: 0, drag: null, folderId: undefined, compact: true }
      return behind ? botRow(behind, alone) : act?.row?.()
    }
    const entry = shown.find((each) => each.id === id)
    return entry && entry.kind !== 'pins'
      ? botRow(entry, {
          index: 0,
          drag: null,
          folderId: undefined,
          rename:
            id === renameId
              ? { beginRename: true, onBeginRenameConsumed: () => setRenameId(null) }
              : undefined
        })
      : null
  }
  const subjectOf = (row: BloodControl['row']): GuestId | null => {
    const id =
      row?.kind === 'bot'
        ? shown[row.at]?.id
        : row?.kind === 'line'
          ? lineKeys.current[row.at]
          : undefined
    return id !== undefined && id !== 'pins' && row
      ? { kind: row.kind === 'line' ? 'line' : 'bot', id }
      : null
  }

  useImperativeHandle(ref, () => ({
    nameOf: ({ row }) => subjectOf(row)?.id ?? null,
    cardTrigger: ({ row }) => {
      const who = subjectOf(row)
      if (!who || lifted || !book.restOn(who.id)?.hasCard) {
        return null
      }
      visited.current = who.id
      const own = guests.current?.ask(who, 'card')
      const trigger = '[data-slot="hover-card-trigger"]'
      return own?.matches(trigger)
        ? own
        : (own?.querySelector(trigger) ?? own?.closest(trigger) ?? null)
    },
    menuOf: ({ what, at }) => {
      if (what === BLOOD_TOLD.newBotMenu) {
        return {
          kind: 'newBot',
          menu: {
            canCreateGroup: bots.length >= 2,
            onNewBot: creation.openNew,
            onImport: creation.openImport,
            onNewGroup: () => setEditingGroup('new'),
            onNewFolder: () => folderMenu.current?.make()
          }
        }
      }
      if (what === BLOOD_TOLD.finishedFilter) {
        return { kind: 'finishedFilter' }
      }
      const kind =
        what === BLOOD_TOLD.botMenu || what === BLOOD_TOLD.folderMenu
          ? 'bot'
          : what === BLOOD_TOLD.lineMenu
            ? 'line'
            : null
      const who = kind && subjectOf({ kind, at })
      const act = who && book.actOf(who.id)
      if (!who || (kind === 'line' && !act?.row && !act?.entryId)) {
        return null
      }
      const row = guests.current?.ask(who, 'menu')
      return row ? { kind: 'bot', row } : null
    },
    left: () => {
      visited.current = null
      guests.current?.left()
    },
    grab: ({ row }, { clientX, clientY, pointerId, pointerType }) => {
      const who = row?.kind === 'bot' ? subjectOf(row) : null
      if (who && canReorder) {
        press({ id: who.id, x: clientX, y: clientY, pointerId, pointerType })
      }
    },
    pinKey,
    answer: ({ what, at }) => {
      const bot = book.actOf(shown[at]?.id ?? '')
      const line = book.actOf(lineKeys.current[at] ?? '')
      switch (what) {
        case BLOOD_TOLD.toggleBots:
          if (!search.endForFold()) {
            appStoreActions.toggleCollapsedGroup(BOTS_GROUP_KEY)
          }
          return true
        case BLOOD_TOLD.findBot:
          search.toggleOpen()
          return true
        case BLOOD_TOLD.openBot:
          bot?.open()
          return true
        case BLOOD_TOLD.foldBot:
          bot?.fold?.()
          return true
        case BLOOD_TOLD.review:
          bot?.review?.()
          return true
        case BLOOD_TOLD.openLine:
          line?.open()
          return true
        case BLOOD_TOLD.foldLine:
          line?.fold?.()
          return true
        case BLOOD_TOLD.firstBot:
          creation.openNew()
          return true
        default:
          return false
      }
    }
  }))

  return (
    <BotFolderProvider
      enabled
      listRef={stand}
      list={list}
      order={order}
      savedEntries={savedEntries}
      selectionForEntry={notSelected}
      endForReveal={search.endForReveal}
      onNewBotInFolder={creation.openNewInFolder}
    >
      <FolderActions ref={folderMenu} />
      <div ref={stand} data-bot-sidebar-list="" hidden />
      {/* The attribute gives it the color of the app's tree lines. */}
      <span ref={probe} data-worktree-lineage-guides="" className="invisible absolute" />
      <BotListHeld value={held}>
        <BotRowsFacts
          book={book}
          shown={shown}
          facts={facts}
          permissions={permissions}
          savedIds={savedIds}
          pinned={pinned}
          allBots={allBots}
          open={open}
          activeId={activeId}
          activeGroupId={activeGroupId}
          onReview={onReview}
        />
      </BotListHeld>
      <BotGuests
        ref={guests}
        renaming={renameShown ? renameId : null}
        placeOf={placeOf}
        isHeld={({ id }) => id === visited.current && isHeld()}
        onEditing={({ kind, id }) => {
          if (kind === 'bot' && !open) {
            guests.current?.close()
            setRenameId(id)
            appStoreActions.toggleCollapsedGroup(BOTS_GROUP_KEY)
          }
        }}
      >
        {guestRow}
      </BotGuests>
      {lifted && listTop !== undefined ? (
        <BotDragList
          ref={dragList}
          list={list}
          order={order}
          allEntries={allEntries}
          place={{ top: listTop, height: listHeight }}
          header={header}
          offset={lifted.offset}
          onReview={review}
          onDrag={onDrag}
          onEnd={(by) => {
            if (Math.abs(by) >= 1) {
              scrollRows(listTop + 20, by)
            }
            setLifted(null)
          }}
          rowOf={(entry, index, drag) => {
            const folderId = pinned?.own.has(entry.id)
              ? undefined
              : grouped?.byKey.get(entry.id)?.id
            return botRow(entry, { index, drag, folderId })
          }}
        />
      ) : null}
      <div
        className={cn(
          'absolute inset-x-0 z-10 flex flex-col',
          !search.open && 'invisible',
          !search.showingResults && 'pointer-events-none *:pointer-events-auto'
        )}
        style={
          place && { top: place.top, height: search.showingResults ? place.height : undefined }
        }
      >
        <BotSidebarSearchHost
          search={search}
          isDragArmed={() => lifted !== null}
          panel={{
            entries: findable,
            allEntries: savedEntries,
            bots: allBots,
            onRenameEntry: (id) => {
              // Not `cancel`, which would give the search button the focus the name needs.
              search.toggleOpen()
              setRenameId(id)
              setRenamedId(id)
            },
            onManageGroupMembers: setEditingGroup
          }}
        >
          {null}
        </BotSidebarSearchHost>
      </div>
      {creation.dialog ? <LazyBotCreationDialog {...creation.dialog} onOpened={nothing} /> : null}
      {editingGroup ? (
        <LazyBotGroupMembersDialog
          group={editingGroup === 'new' ? undefined : editingGroup}
          onClose={() => setEditingGroup(null)}
        />
      ) : null}
    </BotFolderProvider>
  )
}
