const keyOf = (accountId: string): string => `bloom.providers.open.${accountId}`

/** Null where the person never folded or opened it. */
export function rememberedFold(accountId: string): boolean | null {
  try {
    const said = window.localStorage.getItem(keyOf(accountId))
    return said === null ? null : said === 'yes'
  } catch {
    return null
  }
}

export function rememberFold(accountId: string, open: boolean): void {
  try {
    window.localStorage.setItem(keyOf(accountId), open ? 'yes' : 'no')
  } catch {
    // Without storage it is only not remembered.
  }
}
