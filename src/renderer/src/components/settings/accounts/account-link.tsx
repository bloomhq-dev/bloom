import type { ComponentProps } from 'react'
import { Button } from '../../ui/button'

/** A thing to do that stands inside a sentence of a card. */
export function AccountLink(
  props: Omit<ComponentProps<typeof Button>, 'variant' | 'size'>
): React.JSX.Element {
  return <Button type="button" variant="link-accent" size="inlineText" {...props} />
}
