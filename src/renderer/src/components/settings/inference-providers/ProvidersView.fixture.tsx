// Settings › Providers, with made-up computers.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { ProviderComputer } from './ProviderKeyCard'
import { ProvidersView } from './ProvidersView'

const noop = async (): Promise<void> => undefined
const computers = (providerId: string): ProviderComputer[] => [
  { id: 'local', name: 'MacBook Pro', isHere: true, state: 'saved' },
  {
    id: 'studio',
    name: 'Studio server',
    isHere: false,
    state: providerId === 'relace' ? 'saved' : 'none'
  },
  { id: 'build', name: 'Build server', isHere: false, state: 'older' },
  { id: 'travel', name: 'Travel laptop', isHere: false, state: 'away' }
]
const none = (): ProviderComputer[] =>
  computers('').map((each) => (each.state === 'saved' ? { ...each, state: 'none' } : each))

const page = (computersOf: (id: string) => ProviderComputer[], width = 784) =>
  defineFixture({
    look: 'studio',
    width,
    render: () => (
      <div className="bg-background p-8 text-foreground">
        <ProvidersView
          computersOf={computersOf}
          actionsOf={() => ({ save: noop, give: noop, takeOut: noop })}
        />
      </div>
    )
  })

export const saved = page(computers)
export const firstTime = page(none)
export const narrow = page(computers, 420)
