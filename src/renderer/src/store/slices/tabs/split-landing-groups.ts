import type { StoreApi } from 'zustand'
import type { AppState } from '../../types'
import type { TabGroup } from '#shared/workspace-layout/tab-groups/tab-types'
import { FLOATING_TERMINAL_WORKTREE_ID } from '#shared/workspace/identity/floating-workspace-id'

type SplitLandingMarks = Pick<AppState, 'groupsByWorktree' | 'splitLandingGroupIds'>
type SplitLandingState = SplitLandingMarks & Pick<AppState, 'activeGroupIdByWorktree'>

/** A chat split's chooser pane while it is still empty; other empty groups await content already chosen. */
export function isSplitLandingGroup(
  state: SplitLandingMarks,
  worktreeId: string,
  group: TabGroup | undefined
): group is TabGroup {
  return (
    group !== undefined &&
    state.splitLandingGroupIds?.[group.id] === worktreeId &&
    worktreeId !== FLOATING_TERMINAL_WORKTREE_ID &&
    group.tabOrder.length === 0
  )
}

/** A waiting chooser keeps its workspace open when the last tab beside it closes. */
export function hasSplitLandingGroup(state: SplitLandingMarks, worktreeId: string): boolean {
  return (state.groupsByWorktree?.[worktreeId] ?? []).some((group) =>
    isSplitLandingGroup(state, worktreeId, group)
  )
}

export function findFocusedSplitLandingGroup(
  state: SplitLandingState,
  worktreeId: string | null | undefined
): TabGroup | null {
  if (!worktreeId) {
    return null
  }
  const groupId = state.activeGroupIdByWorktree?.[worktreeId]
  const group = state.groupsByWorktree?.[worktreeId]?.find((candidate) => candidate.id === groupId)
  return isSplitLandingGroup(state, worktreeId, group) ? group : null
}

const RELOAD_KEY = 'orca-split-landing-groups'

function readMarksBeforeReload(): Record<string, string> {
  try {
    return JSON.parse(globalThis.sessionStorage?.getItem(RELOAD_KEY) ?? '{}')
  } catch {
    return {}
  }
}

/** Main keeps empty groups through a window reload, so their choosers come back with them. */
export function keepSplitLandingGroupsThroughReload(api: StoreApi<AppState>): void {
  const waiting = new Map(Object.entries(readMarksBeforeReload()))
  api.subscribe((state, previous) => {
    if (state.groupsByWorktree !== previous.groupsByWorktree && waiting.size > 0) {
      const returned = [...waiting].filter(([groupId, worktreeId]) =>
        state.groupsByWorktree[worktreeId]?.some((group) => group.id === groupId)
      )
      if (returned.length > 0) {
        returned.forEach(([groupId]) => waiting.delete(groupId))
        api.setState({
          splitLandingGroupIds: { ...state.splitLandingGroupIds, ...Object.fromEntries(returned) }
        })
        return
      }
    }
    if (state.splitLandingGroupIds !== previous.splitLandingGroupIds) {
      const marks = { ...Object.fromEntries(waiting), ...state.splitLandingGroupIds }
      globalThis.sessionStorage?.setItem(RELOAD_KEY, JSON.stringify(marks))
    }
  })
}

/** Drops a chooser mark once its group is gone, whichever path removed it. */
export function pruneSplitLandingGroupsOnGroupRemoval(api: StoreApi<AppState>): void {
  api.subscribe((state, previous) => {
    const marks = state.splitLandingGroupIds
    if (state.groupsByWorktree === previous.groupsByWorktree || isEmpty(marks)) {
      return
    }
    const live = Object.entries(marks).filter(([groupId, worktreeId]) =>
      state.groupsByWorktree[worktreeId]?.some((group) => group.id === groupId)
    )
    if (live.length < Object.keys(marks).length) {
      api.setState({ splitLandingGroupIds: Object.fromEntries(live) })
    }
  })
}

function isEmpty(record: Record<string, string>): boolean {
  for (const _ in record) {
    return false
  }
  return true
}
