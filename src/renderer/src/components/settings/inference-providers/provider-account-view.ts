import type {
  ProviderAccountState,
  ProviderAccountsStatus
} from '#shared/inference-providers/provider-accounts'

/** One computer, as one account sees it. */
export type ProviderComputer = {
  id: string
  name: string
  isHere: boolean
  state: 'saved' | 'none' | 'unreadable' | 'older' | 'away' | 'cannot-seal' | 'reading'
  openCode: ProviderAccountsStatus['openCode'] | null
  account: ProviderAccountState | null
}

export type ProviderAccountView = {
  id: string
  name: string
  computers: readonly ProviderComputer[]
}

export type ProviderAccountActions = {
  save: (
    accountId: string,
    input: { name: string; key: string },
    computerIds: readonly string[]
  ) => Promise<void>
  rename: (accountId: string, name: string) => Promise<void>
  give: (accountId: string, computerId: string) => Promise<void>
  takeOut: (accountId: string, computerId: string) => Promise<void>
  /** One small paid request from each of these computers. */
  test: (accountId: string, computerIds: readonly string[]) => Promise<void>
  /** Lets an account go on whose provider no longer says who answers. */
  goOn: (accountId: string, computerIds: readonly string[]) => Promise<void>
}

export const needsPerson = ({ state, account }: ProviderComputer): boolean =>
  state === 'saved' && account?.stopped?.unproven === true

export const takesKey = ({ state }: ProviderComputer): boolean =>
  state === 'saved' || state === 'none' || state === 'unreadable'

export const canTest = ({ state, openCode }: ProviderComputer): boolean =>
  state === 'saved' && openCode?.state === 'good'
