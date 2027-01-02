import type { UISlice } from '@/store/slices/ui/ui-slice-contract'

function hasWorktreeHistory(activeView: UISlice['activeView']): boolean {
  return (
    activeView === 'terminal' ||
    activeView === 'tasks' ||
    activeView === 'automations' ||
    activeView === 'artifacts' ||
    activeView === 'skills' ||
    activeView === 'team' ||
    activeView === 'plugins' ||
    activeView === 'services'
  )
}

/** Back/forward act on the view behind; not while a modal is open over it. */
export function canNavigateWorktreeHistory(
  state: Pick<UISlice, 'activeView' | 'activeModal'>
): boolean {
  return state.activeModal === 'none' && hasWorktreeHistory(state.activeView)
}
