import { BotAppBrandLogo, hasBotAppBrand } from '@/components/bots/apps/BotAppBrandLogo'
import { botAppLogoSource } from '@/components/bots/apps/bot-app-logo-source'
import { BotAppLogo } from '@/components/bots/apps/BotAppRow'
import type { FindItem } from './find-items'

function brandOf(item: FindItem): string | null {
  if (item.kind !== 'service') {
    return null
  }
  if (item.from === 'own') {
    const source = botAppLogoSource(item.name, item.detail)
    return source?.kind === 'brand' ? source.id : null
  }
  return item.from === 'app' ? item.app.id : item.from === 'connector' ? item.connector.id : null
}

/** Its sign when the app carries it, else its first letter; never a picture from outside. */
export function FindSign({
  item,
  size = 'lg'
}: {
  item: FindItem
  size?: 'catalog' | 'lg'
}): React.JSX.Element {
  const brand = brandOf(item)
  return brand && hasBotAppBrand(brand) ? (
    <BotAppBrandLogo app={{ id: brand }} size={size} />
  ) : (
    <BotAppLogo
      plain
      size={size}
      icon={
        <span aria-hidden className="text-base font-semibold text-foreground uppercase">
          {/* The first whole character, also of an emoji. */}
          {[...item.name][0]}
        </span>
      }
    />
  )
}
