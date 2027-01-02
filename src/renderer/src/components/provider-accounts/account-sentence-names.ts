export type NamedAccountRow = {
  id: string
  name: string
  /** Plan and organisation, as they stand on the row. */
  facts: readonly string[]
}

/** Ids of the rows that share their name with another one, so what differs must stand out. */
export function managedAccountFactsDiffer(rows: readonly NamedAccountRow[]): ReadonlySet<string> {
  const counts = new Map<string, number>()
  for (const { name } of rows) {
    counts.set(name.toLowerCase(), (counts.get(name.toLowerCase()) ?? 0) + 1)
  }
  return new Set(
    rows.filter(({ name }) => (counts.get(name.toLowerCase()) ?? 0) > 1).map(({ id }) => id)
  )
}

/** An account in a sentence: "poppy@example.com (Team, Petal Works)" where the address alone is not enough. */
export function accountSentenceName(rows: readonly NamedAccountRow[], id: string): string | null {
  const row = rows.find((each) => each.id === id)
  if (!row) {
    return null
  }
  return managedAccountFactsDiffer(rows).has(id) && row.facts.length > 0
    ? `${row.name} (${row.facts.join(', ')})`
    : row.name
}
