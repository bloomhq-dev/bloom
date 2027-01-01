import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { nativeChatAppearanceStyle } from '../../appearance/native-chat-appearance-style'
import { NativeChatComposerField } from '../editor/NativeChatComposerField'
import { SettingsSwitchRow } from '../../../settings/form-controls/SettingsFormControls'
import {
  getChatBehaviorEntriesByKey,
  getChatBehaviorSearchEntries
} from '../../../settings/chat/chat-behavior-search'
import { NativeChatComposerDetails } from './NativeChatComposerDetails'
import {
  COMPOSER_DETAILS_FIXTURE_TAB,
  composerDetailsFixtureStore
} from './composer-details-fixture-store'
import {
  NativeChatComposerDetailsProvider,
  NativeChatComposerDetailsSlot
} from './composer-details-slot'
import { ChatSettingsSection } from '../../../settings/chat/ChatSettingsSection'
import { ActiveSettingsSectionProvider } from '../../../settings/section-layout/SettingsSection'
import { LOCAL_SETTINGS_HOST_SCOPE } from '@/runtime/hosts/selection/settings-host-scope'
import { appStoreActions } from '@/store/actions'

const noop = () => {}
const ime = { isComposing: () => false, ownsKeyDown: () => false, reset: noop, setComposing: noop }

function ComposerDetailsPreview(): React.JSX.Element {
  const shown = useAppStoreKey(
    'settings',
    (settings) => settings?.nativeChatComposerDetails === true
  )
  const title = getChatBehaviorEntriesByKey().composerDetails.title
  return (
    <div className="flex flex-col gap-3">
      <div className="px-3">
        <SettingsSwitchRow
          label={title}
          checked={shown}
          onChange={() =>
            useAppStore.setState((state) => ({
              settings: state.settings && { ...state.settings, nativeChatComposerDetails: !shown }
            }))
          }
        />
      </div>
      <div
        data-native-chat-root=""
        className="native-chat-appearance flex h-56 flex-col justify-end bg-chat-canvas"
        style={nativeChatAppearanceStyle({})}
      >
        <NativeChatComposerDetailsProvider>
          <div className="relative [container-type:inline-size]">
            <p className="px-4 pb-8 text-sm text-chat-foreground">
              The onboarding checklist now opens on first launch.
            </p>
            <NativeChatComposerDetailsSlot />
          </div>
          <NativeChatComposerDetails terminalTabId={COMPOSER_DETAILS_FIXTURE_TAB} />
          <NativeChatComposerField
            draftScopeKey="fixture:composer-details"
            textareaRef={{ current: null }}
            draft=""
            disabled={false}
            hasPty
            canSend
            autocomplete={{ mode: 'none' }}
            mentionFiles={{ files: [], loading: false, failed: false }}
            activeSuggestion={0}
            notices={[]}
            imageAttachments={[]}
            sendButtonDisabled
            isWorking={false}
            hasDraft={false}
            attachDisabled={false}
            dictationDisabled={false}
            isDictating={false}
            isDictationHoldMode={false}
            imeEnterGesture={ime}
            onDraftChange={noop}
            onTextareaSelect={noop}
            onKeyDown={noop}
            onImeSettled={noop}
            onPaste={noop}
            pickerListboxId="fixture-composer-details-picker"
            onChoosePickerItem={noop}
            onRetrySkills={noop}
            onChooseMentionFile={noop}
            onRemoveImageAttachment={noop}
            onAttach={noop}
            onDictationToggle={noop}
            onDictationHoldStart={noop}
            onDictationHoldEnd={noop}
            onSend={noop}
            sessionOptionsSurface={null}
            sessionOptionsSnapshot={[]}
          />
        </NativeChatComposerDetailsProvider>
      </div>
    </div>
  )
}

// The details stand over the transcript's end, so the field ends 16px (pb-4) below the card either way.
function checkRow(frame: HTMLElement, expectShown: boolean): void {
  const field = frame.querySelector<HTMLElement>('[data-composer-field]')
  const card = frame.querySelector<HTMLElement>('[data-native-chat-dock-pinned]')
  if (!field || !card) {
    throw new Error('The composer must render')
  }
  const details = frame.querySelector<HTMLElement>('[data-native-chat-composer-labels]')
  if (Boolean(details) !== expectShown) {
    throw new Error(expectShown ? 'The details must show' : 'The details must not render')
  }
  const gap = field.getBoundingClientRect().bottom - card.getBoundingClientRect().bottom
  if (Math.abs(gap - 16) > 1) {
    throw new Error(`No band may stay under the composer (gap ${gap}px)`)
  }
  const box = details?.getBoundingClientRect()
  if (box && box.right > card.getBoundingClientRect().left + card.offsetWidth / 2 - 16) {
    throw new Error('The details must end before the button in the middle')
  }
}

function detailsFixture(width: number, on: boolean, toggle = false) {
  return defineFixture({
    width,
    store: composerDetailsFixtureStore,
    setup: () => {
      useAppStore.setState((state) => ({
        settings: {
          ...getDefaultSettings('/home/fixture'),
          ...state.settings,
          machineName: 'Studio Mac',
          nativeChatComposerDetails: on
        }
      }))
    },
    render: () => <ComposerDetailsPreview />,
    interact: async (frame) => {
      checkRow(frame, on)
      if (toggle) {
        frame.querySelector<HTMLButtonElement>('[role="switch"]')?.click()
        await new Promise((resolve) => requestAnimationFrame(resolve))
        checkRow(frame, !on)
      }
    }
  })
}

export const off640 = detailsFixture(640, false)
export const on640 = detailsFixture(640, true)
export const off260 = detailsFixture(260, false)
export const on260 = detailsFixture(260, true)
export const off320 = detailsFixture(320, false)
export const on320 = detailsFixture(320, true)
export const off390 = detailsFixture(390, false)
export const on390 = detailsFixture(390, true)
export const off720 = detailsFixture(720, false)
export const on720 = detailsFixture(720, true)
export const turnedOn640 = detailsFixture(640, false, true)
export const turnedOff260 = detailsFixture(260, true, true)

function ChatSettingsSearchPreview(): React.JSX.Element | null {
  const settings = useAppStoreKey('settings')
  const updateSettings = appStoreActions.updateSettings
  return settings ? (
    <ActiveSettingsSectionProvider value="chat">
      <ChatSettingsSection
        settings={settings}
        updateSettings={updateSettings}
        writeSourceControlAiSettings={async () => {}}
        searchEntries={getChatBehaviorSearchEntries()}
        showDesktopOnlySettings
        hostScope={LOCAL_SETTINGS_HOST_SCOPE}
        isMounted
      />
    </ActiveSettingsSectionProvider>
  ) : null
}

function settingsFixture(width: number) {
  return defineFixture({
    width,
    store: { settingsSearchQuery: 'composer' },
    render: () => (
      <div className="settings-view-shell bg-background p-6 text-foreground">
        <ChatSettingsSearchPreview />
      </div>
    )
  })
}

export const inSettings = settingsFixture(820)
export const inNarrowSettings = settingsFixture(360)
