import {
  isWithinOnePaletteEdit,
  PALETTE_TYPO_MIN_LENGTH
} from '#shared/palette-match/typo-distance'

function swapsTwoNeighbours(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false
  }
  let first = 0
  while (first < a.length && a[first] === b[first]) {
    first += 1
  }
  return (
    first + 1 < a.length &&
    a[first] === b[first + 1] &&
    a[first + 1] === b[first] &&
    a.slice(first + 2) === b.slice(first + 2)
  )
}

function near(typed: string, word: string): boolean {
  return (
    swapsTwoNeighbours(typed, word) ||
    isWithinOnePaletteEdit(
      { text: typed, codePointLength: typed.length },
      { text: word, codePointLength: word.length }
    )
  )
}

/** One small mistake in a word of four letters or more whose first letter is right: usgae, setings, acounts. */
export function isNearPaletteWord(typed: string, word: string): boolean {
  if (typed.length < PALETTE_TYPO_MIN_LENGTH || typed[0] !== word[0]) {
    return false
  }
  // The word may be half typed: "shorcu" is near the start of "shortcuts".
  return (
    near(typed, word) || (word.length > typed.length && near(typed, word.slice(0, typed.length)))
  )
}

/** "nb" for New bot: the first letters of a name of two words or more. */
export function paletteInitials(words: readonly string[]): string {
  return words.length > 1 ? words.map((word) => word[0]).join('') : ''
}
