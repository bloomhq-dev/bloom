import type { AppState } from '@/store/types'
import type {
  Tab,
  TabGroup,
  TabGroupLayoutNode
} from '#shared/workspace-layout/tab-groups/tab-types'

const NONE: ReadonlySet<string> = new Set()

/** Groups whose every tab stands outside the panes. One always stays: a workspace is never without a pane. */
export function groupsOutOfView(
  groups: readonly Pick<TabGroup, 'id'>[],
  tabs: readonly Pick<Tab, 'groupId' | 'contentType' | 'entityId'>[],
  outside: ReadonlySet<string>
): ReadonlySet<string> {
  if (outside.size === 0) {
    return NONE
  }
  const away = new Set<string>()
  const inView = new Set<string>()
  for (const tab of tabs) {
    const isOutside = tab.contentType === 'browser' && outside.has(tab.entityId)
    ;(isOutside ? away : inView).add(tab.groupId)
  }
  const hidden = groups.filter(({ id }) => away.has(id) && !inView.has(id)).map(({ id }) => id)
  return new Set(hidden.length === groups.length ? hidden.slice(1) : hidden)
}

/** The splits as they are drawn: a side with nothing in view gives its room to the other. */
export function layoutInView(
  node: TabGroupLayoutNode,
  hidden: ReadonlySet<string>
): TabGroupLayoutNode | null {
  if (hidden.size === 0) {
    return node
  }
  if (node.type === 'leaf') {
    return hidden.has(node.groupId) ? null : node
  }
  const first = layoutInView(node.first, hidden)
  const second = layoutInView(node.second, hidden)
  return first && second ? { ...node, first, second } : (first ?? second)
}

/** The saved splits of a workspace without what stands outside the panes. */
export function workspaceLayoutInView(
  state: Pick<AppState, 'layoutByWorktree' | 'groupsByWorktree' | 'unifiedTabsByWorktree'>,
  worktreeId: string,
  outside: ReadonlySet<string>
): TabGroupLayoutNode | undefined {
  const layout = state.layoutByWorktree?.[worktreeId]
  if (!layout || outside.size === 0) {
    return layout
  }
  const hidden = groupsOutOfView(
    state.groupsByWorktree[worktreeId] ?? [],
    state.unifiedTabsByWorktree[worktreeId] ?? [],
    outside
  )
  return layoutInView(layout, hidden) ?? layout
}
