import { describe, expect, it } from 'vitest'
import { readApprovalToolInput } from './approval-tool-input'

const detail = (input: unknown): string => JSON.stringify(input, null, 2)
const path = '/shop/src/total.js'

// A person allows what this shows, so whatever it cannot show whole has to stay raw.
describe('what an approval of raw tool input shows', () => {
  it('shows every line of an edit, with what stays as context', () => {
    const shown = readApprovalToolInput(
      detail({ file_path: path, old_string: 'a\nb\nc', new_string: 'a\nB\nB2\nc' })
    )
    expect(shown?.text).toBe(`edit ${path}\n\n a\n-b\n+B\n+B2\n c`)
    expect(shown?.change).toMatchObject({ path, added: 2, removed: 1 })
  })

  it('says that a write is the whole file', () => {
    const shown = readApprovalToolInput(detail({ file_path: path, content: 'a\nb\n' }))
    expect(shown?.text).toBe(`write ${path}\n\n+a\n+b`)
    expect(shown?.change).toMatchObject({ added: 2, removed: 0, wholeFile: true })
  })

  it.each([
    { file_path: path, old_string: 'a', new_string: 'b', replace_all: true },
    { file_path: path, old_string: 'a', new_string: 'b', also: 'this' },
    { file_path: path, old_string: 'a', new_string: 'a ' },
    { file_path: path, old_string: 'a\n', new_string: 'b' },
    { file_path: path, old_string: '', new_string: 'b' },
    { file_path: path, content: 'safe() // \u202E hidden' },
    { file_path: path, content: 'a\rb' },
    { file_path: path, content: '' },
    { command: 'rm x' }
  ])('leaves %j as it came', (input) => {
    expect(readApprovalToolInput(detail(input))).toBeNull()
  })

  it('leaves a detail that was cut short as it came', () => {
    expect(readApprovalToolInput('{ "file_path": "/a", "content": "lo')).toBeNull()
  })
})
