import { defineFixture } from '../../component-fixtures/component-fixture'
import { ProviderSwitchNote } from './ProviderSwitchNote'

export const both = defineFixture({
  look: 'studio',
  width: 340,
  render: () => (
    <div className="bg-popover text-popover-foreground">
      <ProviderSwitchNote
        switches={[
          { agent: null, providerId: 'opencode' },
          { agent: 'review', providerId: 'openrouter' }
        ]}
      />
    </div>
  )
})
