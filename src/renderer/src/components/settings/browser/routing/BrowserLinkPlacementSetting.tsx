import type { GlobalSettings } from '#shared/settings/global-settings-types'
import type { BrowserLinkOpenAs } from '#shared/browser/navigation/browser-link-opening-settings'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { SettingsRow, SettingsSegmentedControl } from '../../form-controls/SettingsFormControls'
import { getLinkPlacementSearchEntry } from './browser-link-routing-copy'
import { useWindowLook } from '@/components/looks/use-window-look'
import { useTranslate } from '../../../../i18n/use-translate'

type BrowserLinkPlacementSettingProps = {
  settings: Pick<GlobalSettings, 'openLinksInAppPlacement'>
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

export function BrowserLinkPlacementSetting({
  settings,
  updateSettings
}: BrowserLinkPlacementSettingProps): React.JSX.Element {
  const t = useTranslate()
  const hasCard = useWindowLook() === 'studio'
  const words = getLinkPlacementSearchEntry(t)
  const entry = hasCard
    ? {
        ...words,
        description: t(
          'components.linkPlace.settingDescriptionSidebar',
          'Window floats over the whole app. Sidebar opens in the Browser card on the right. Tab opens beside the other tabs.'
        )
      }
    : words

  return (
    <SearchableSetting
      title={entry.title}
      description={entry.description}
      keywords={entry.keywords}
    >
      <SettingsRow
        label={entry.title}
        description={entry.description}
        control={
          <SettingsSegmentedControl<BrowserLinkOpenAs>
            value={settings.openLinksInAppPlacement ?? 'split'}
            onChange={(value) => updateSettings({ openLinksInAppPlacement: value })}
            ariaLabel={entry.title}
            size="sm"
            options={[
              {
                value: 'window',
                label: t('components.linkPlace.windowShort', 'Window')
              },
              {
                value: 'split',
                label: hasCard
                  ? t('components.linkPlace.sidebarShort', 'Sidebar')
                  : t('auto.components.settings.BrowserLinkPlacementSetting.split', 'Split')
              },
              {
                value: 'tab',
                label: t('auto.components.settings.BrowserLinkPlacementSetting.tab', 'Tab')
              }
            ]}
          />
        }
      />
    </SearchableSetting>
  )
}
