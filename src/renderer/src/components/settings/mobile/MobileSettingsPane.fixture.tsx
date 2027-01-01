import { defineFixture } from '@/component-fixtures/component-fixture'
import { ConfirmationDialogProvider } from '@/components/dismiss/confirmation/confirmation-dialog'
import { MobileSettingsPane } from './MobileSettingsPane'

export const inPane = defineFixture({
  width: 720,
  setup: () => {
    window.api.mobile.listNetworkInterfaces = async () => ({ interfaces: [] })
    window.api.mobile.listDevices = async () => ({ devices: [] })
    window.api.mobile.getRelayStatus = async () => ({ status: 'offline' })
  },
  render: () => (
    <ConfirmationDialogProvider>
      <div className="settings-view-shell p-6">
        <MobileSettingsPane />
      </div>
    </ConfirmationDialogProvider>
  )
})
