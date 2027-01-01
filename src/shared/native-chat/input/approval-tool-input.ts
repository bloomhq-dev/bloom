import { isPlainRecord } from '../../validation/plain-record'
import type { NativeChatApprovalChange } from './native-chat-approval-change'

const INVISIBLE = /[\s\p{Cc}\p{Default_Ignorable_Code_Point}]+/gu
/** Characters a person could not see in the text, which the raw input writes out as codes. */
const UNSEEN_CHARACTER = /(?![\n\t])[\p{Cc}\p{Default_Ignorable_Code_Point}]/u
const EDIT_FIELDS = new Set(['file_path', 'old_string', 'new_string', 'replace_all'])
const WRITE_FIELDS = new Set(['file_path', 'content'])
const PREVIEW_LINES = 12

type Line = { mark: '+' | '-' | ' '; text: string }

function linesOf(text: string): string[] {
  const lines = text.split('\n')
  return lines.at(-1) === '' ? lines.slice(0, -1) : lines
}

/** What stays the same at both ends is context; the rest is all old, then all new. */
function editLines(oldText: string, newText: string): Line[] {
  const before = linesOf(oldText)
  const after = linesOf(newText)
  const shortest = Math.min(before.length, after.length)
  let start = 0
  while (start < shortest && before[start] === after[start]) {
    start += 1
  }
  let end = 0
  while (end < shortest - start && before.at(-1 - end) === after.at(-1 - end)) {
    end += 1
  }
  const marked = (mark: Line['mark'], lines: string[]): Line[] =>
    lines.map((text) => ({ mark, text }))
  return [
    ...marked(' ', before.slice(0, start)),
    ...marked('-', before.slice(start, before.length - end)),
    ...marked('+', after.slice(start, after.length - end)),
    ...marked(' ', before.slice(before.length - end))
  ]
}

/** An edit or a written file whose approval holds only the tool's raw input, as older servers send it.
 *  Null for anything this would not show whole: the card then shows the raw input. */
export function readApprovalToolInput(
  detail: string
): { change: NativeChatApprovalChange; text: string } | null {
  let input: unknown
  try {
    input = detail.startsWith('{') ? JSON.parse(detail) : null
  } catch {
    return null
  }
  if (!isPlainRecord(input)) {
    return null
  }
  const { file_path: path, content, old_string: oldText, new_string: newText } = input
  const fields = Object.keys(input)
  const edits =
    fields.every((field) => EDIT_FIELDS.has(field)) &&
    (input.replace_all === undefined || input.replace_all === false) &&
    typeof oldText === 'string' &&
    oldText !== '' &&
    typeof newText === 'string' &&
    oldText.endsWith('\n') === newText.endsWith('\n') &&
    oldText.replace(INVISIBLE, '') !== newText.replace(INVISIBLE, '')
  const writes = fields.every((field) => WRITE_FIELDS.has(field)) && typeof content === 'string'
  const shown = edits ? [oldText, newText] : writes ? [content] : null
  if (
    typeof path !== 'string' ||
    path === '' ||
    path.includes('\n') ||
    shown === null ||
    [path, ...shown].some((text) => UNSEEN_CHARACTER.test(text))
  ) {
    return null
  }
  const lines: Line[] = edits
    ? editLines(oldText, newText)
    : shown.flatMap(linesOf).map((text) => ({ mark: '+', text }))
  const changed = lines.flatMap(({ mark, text }, row) =>
    mark === ' ' ? [] : [{ mark, text, row }]
  )
  if (changed.length === 0) {
    return null
  }
  return {
    change: {
      path,
      lines: changed.slice(0, PREVIEW_LINES).map(({ mark, text, row }) => ({
        kind: mark === '+' ? 'add' : 'del',
        text,
        startsRegion: false,
        row
      })),
      added: changed.filter(({ mark }) => mark === '+').length,
      removed: changed.filter(({ mark }) => mark === '-').length,
      ...(edits ? {} : { wholeFile: true as const })
    },
    text: `${edits ? 'edit' : 'write'} ${path}\n\n${lines.map(({ mark, text }) => mark + text).join('\n')}`
  }
}
