// What the provider's own refusals mean, in a line for a person.
import { isPlainRecord } from '#shared/validation/plain-record'

export type RefusalKind = 'used-up' | 'key' | 'busy' | 'other'

const USED_UP =
  /insufficient[_ ](quota|credit|balance|funds)|no_providers_available|spend(ing)?[_ ]cap|out of credits?|usage limit/i

export function refusalKind(status: number, body: string): RefusalKind {
  if (status === 402 || ((status === 403 || status === 429) && USED_UP.test(body))) {
    return 'used-up'
  }
  if (status === 401 || status === 403) {
    return 'key'
  }
  return status === 429 ? 'busy' : 'other'
}

function said(body: string): string {
  try {
    const parsed: unknown = JSON.parse(body)
    const error = isPlainRecord(parsed) ? (parsed.error ?? parsed) : null
    const words = isPlainRecord(error) ? error.message : error
    return typeof words === 'string' ? words : ''
  } catch {
    return ''
  }
}

/** Never with the key in it, also when the provider repeats what it was sent. */
export function refusalWords(
  title: string,
  status: number,
  body: string,
  key: string
): { status: number; message: string } {
  const own = said(body).replaceAll(key, '…').replace(/\s+/g, ' ').trim().slice(0, 400)
  const more = own ? ` It said: ${own}` : ''
  switch (refusalKind(status, body)) {
    case 'used-up':
      // 402 whatever it was: OpenCode would try a 429 again and again.
      return {
        status: 402,
        message: `${title} is used up. The work stopped; no other account or provider took over.${more}`
      }
    case 'key':
      return { status: 401, message: `${title} refused the key.${more}` }
    case 'busy':
      return { status: 429, message: `${title} asks to wait.${more}` }
    case 'other':
      return { status, message: `${title} answered with an error (${status}).${more}` }
  }
}
