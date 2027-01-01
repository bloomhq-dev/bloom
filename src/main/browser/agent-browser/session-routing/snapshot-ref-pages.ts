import { BrowserError } from '../../browser-error'
import type { BrowserManager } from '../../guest-lifecycle/manager/browser-manager'
import { isPlainRecord } from '#shared/validation/plain-record'
import { assertAgentBrowserOperands } from '../protocol/agent-browser-operands'

const MAX_LABELS_PER_PAGE = 2000
const MAX_LABELLED_PAGES = 50
// `- button "Continue" [ref=e5]`. What follows the brackets is a field's value and is not read.
const SNAPSHOT_LABEL = /^\s*- [\w-]+ "((?:[^"\\]|\\.)*)" \[[^\]\n]*\bref=(e\d+)\b/gm

/** Remembers which page each worktree's snapshot refs came from, so they never act on another page. */
export class SnapshotRefPages {
  // Each page has its own ref map; a worktree's unpinned refs belong to the page that last minted refs.
  private readonly refPageByWorktree = new Map<string | undefined, string>()
  /** The label each page's refs showed when they were last read, for saying what a command does. */
  private readonly labelsByPage = new Map<string, Map<string, string>>()

  constructor(
    private readonly browserManager: Pick<
      BrowserManager,
      'getWebContentsIdByTabId' | 'getWorktreeIdForTab'
    >
  ) {}

  recordRefPage(browserPageId: string, reply?: unknown): void {
    this.recordLabels(browserPageId, reply)
    this.refPageByWorktree.set(
      this.browserManager.getWorktreeIdForTab(browserPageId),
      browserPageId
    )
  }

  /** An element's own label ("Continue"), when the agent names it by a ref it was given. */
  labelOf(browserPageId: string, element: string): string | undefined {
    return isSnapshotRef(element)
      ? this.labelsByPage.get(browserPageId)?.get(element.replace(/^(?:@|ref=)/, ''))
      : undefined
  }

  private recordLabels(browserPageId: string, reply: unknown): void {
    const snapshot = isPlainRecord(reply) ? reply.snapshot : undefined
    if (typeof snapshot !== 'string') {
      return
    }
    const labels = this.labelsByPage.get(browserPageId) ?? new Map<string, string>()
    for (const [, label, ref] of snapshot.matchAll(SNAPSHOT_LABEL)) {
      labels.delete(ref)
      labels.set(ref, label.replace(/\\(["\\])/g, '$1'))
    }
    for (const ref of labels.keys()) {
      if (labels.size <= MAX_LABELS_PER_PAGE) {
        break
      }
      labels.delete(ref)
    }
    this.labelsByPage.delete(browserPageId)
    this.labelsByPage.set(browserPageId, labels)
    const oldest = this.labelsByPage.keys().next().value
    if (this.labelsByPage.size > MAX_LABELLED_PAGES && oldest !== undefined) {
      this.labelsByPage.delete(oldest)
    }
  }

  // Reject flag-like operands on typed commands and verify unpinned refs belong to the targeted page.
  assertElementTargets(
    browserPageId: string,
    options: { elements?: readonly (string | undefined)[]; allowFlagElements?: boolean },
    pinnedPage: boolean
  ): void {
    if (!options.elements) {
      return
    }
    if (!options.allowFlagElements) {
      assertAgentBrowserOperands('Element selector', options.elements)
    }
    if (!pinnedPage) {
      this.assertRefsFromPage(browserPageId, options.elements)
    }
  }

  // Refs are numbered per page, so another page's ref would silently match an element here.
  private assertRefsFromPage(
    browserPageId: string,
    elements: readonly (string | undefined)[]
  ): void {
    const ref = elements.find((element) => element !== undefined && isSnapshotRef(element))
    if (!ref) {
      return
    }
    const snapshotPageId = this.refPageByWorktree.get(
      this.browserManager.getWorktreeIdForTab(browserPageId)
    )
    if (!snapshotPageId || snapshotPageId === browserPageId) {
      return
    }
    // The latest snapshot may have been a pinned look elsewhere, so the snapshot hint comes first.
    const pinnedRetry = this.browserManager.getWebContentsIdByTabId().has(snapshotPageId)
      ? `, or pass --page ${snapshotPageId} if ${ref} came from that page's snapshot`
      : ''
    throw new BrowserError(
      'browser_stale_ref',
      `The latest snapshot was of page ${snapshotPageId}, not the current tab (page ${browserPageId}), so ${ref} may point at the wrong element. Run snapshot to get refs for page ${browserPageId}${pinnedRetry}.`
    )
  }
}

// agent-browser reads `@e3`, `ref=e3` and bare `e3` as snapshot refs.
export function isSnapshotRef(element: string): boolean {
  return /^(?:@|ref=)?e\d+$/.test(element)
}
