// The data of each server-sent event, read as the standard says, so no other reader sees more in it.
/** `push` gives the events that are whole; `end` the last one, also without its empty line. */
export function serverSentEvents(maxLength: number) {
  let rest = ''
  let data: string[] = []
  let held = 0
  let started = false
  const take = (line: string): string[] => {
    if (line === '') {
      const whole = data.join('\n')
      data = []
      held = 0
      return whole ? [whole] : []
    }
    if (line === 'data' || line.startsWith('data:')) {
      const said = line.slice(5).replace(/^ /, '')
      held += said.length
      data.push(said)
    }
    return []
  }
  const check = (): void => {
    if (rest.length + held > maxLength) {
      throw new Error('One part of the answer is too large.')
    }
  }
  return {
    push(chunk: string): string[] {
      const text = started ? chunk : chunk.replace(/^\uFEFF/, '')
      started ||= chunk !== ''
      // Most parts of a long line have no end in them, and need no second look at what came before.
      if (!/[\r\n]/.test(text) && !rest.endsWith('\r')) {
        rest += text
        check()
        return []
      }
      // A last \r may be the first half of \r\n.
      const lines = (rest + text).split(/\r\n|\n|\r(?!$)/)
      rest = lines.pop() ?? ''
      const whole = lines.flatMap(take)
      check()
      return whole
    },
    end(): string[] {
      const last = rest.replace(/\r$/, '')
      rest = ''
      return [...(last ? take(last) : []), ...take('')]
    }
  }
}
