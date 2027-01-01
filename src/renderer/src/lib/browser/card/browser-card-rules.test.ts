import { describe, expect, it } from 'vitest'
import {
  agentDone,
  foldedByPerson,
  keptInCard,
  leftCard,
  openedByAgent,
  openedByPage,
  openedByPerson,
  shownByPerson,
  usedByAgent,
  usedByPerson,
  type BrowserCard
} from './browser-card-rules'

const none = (): boolean => false
const only =
  (...ids: string[]) =>
  (id: string): boolean =>
    ids.includes(id)
const look = (card: BrowserCard | null): string =>
  card ? `${card.shownId} ${card.folded ? 'folded' : 'open'} of ${card.pages.length}` : 'no card'

describe('the Browser card', () => {
  it('opens for a page of the person and for a page of an agent', () => {
    expect(look(openedByPerson(null, 'a'))).toBe('a open of 1')
    expect(look(openedByAgent(null, 'a'))).toBe('a open of 1')
  })

  it('folds when the agent is done, keeps the page, and opens again when the agent goes on', () => {
    const done = agentDone(openedByAgent(null, 'a'), 'a', none)
    expect(look(done)).toBe('a folded of 1')
    expect(look(usedByAgent(done, 'a', only('a')))).toBe('a open of 1')
  })

  it('never folds by itself once the person opened, used or unfolded the page', () => {
    const opened = openedByPerson(null, 'a')
    expect(agentDone(opened, 'a', none)).toBe(opened)
    const used = usedByPerson(openedByAgent(null, 'a'), 'a')
    expect(agentDone(used, 'a', none)).toBe(used)
    const unfolded = shownByPerson(agentDone(openedByAgent(null, 'a'), 'a', none), 'a')
    expect(look(agentDone(unfolded, 'a', none))).toBe('a open of 1')
  })

  it('stays folded for a page the person folded while the agent works, but not for a new page', () => {
    const folded = foldedByPerson(openedByAgent(null, 'a'))
    expect(usedByAgent(folded, 'a', only('a'))).toBe(folded)
    expect(look(openedByAgent(folded, 'b'))).toBe('b open of 2')
  })

  it('leaves the page the person looks at, and lists the page of the agent', () => {
    const own = openedByPerson(null, 'a')
    const both = openedByAgent(own, 'b')
    expect(look(both)).toBe('a open of 2')
    expect(look(usedByAgent(both, 'b', only('b')))).toBe('a open of 2')
    expect(look(openedByAgent(foldedByPerson(own), 'b'))).toBe('b open of 2')
  })

  it('goes along with the agent, but not away from a page that is still in use', () => {
    const both = openedByAgent(openedByAgent(null, 'a'), 'b')
    expect(look(both)).toBe('b open of 2')
    expect(look(usedByAgent(both, 'a', only('a', 'b')))).toBe('b open of 2')
    expect(look(usedByAgent(both, 'a', only('a')))).toBe('a open of 2')
    expect(look(agentDone(both, 'b', only('a')))).toBe('a open of 2')
    expect(look(agentDone(both, 'a', none))).toBe('b open of 2')
  })

  it('goes with its last page, and folds when only pages nobody uses are left', () => {
    const one = openedByAgent(null, 'a')
    expect(leftCard(one, 'a', none)).toBeNull()
    expect(leftCard(one, 'x', none)).toBe(one)
    const both = openedByAgent(one, 'b')
    expect(look(leftCard(both, 'b', none))).toBe('a folded of 1')
    expect(look(leftCard(both, 'b', only('a')))).toBe('a open of 1')
    expect(look(leftCard(both, 'a', none))).toBe('b open of 1')
    expect(look(leftCard(openedByPerson(openedByPerson(null, 'a'), 'b'), 'b', none))).toBe(
      'a open of 1'
    )
  })

  it('does not open for the next page when the person had folded it', () => {
    const folded = foldedByPerson(openedByPerson(openedByPerson(null, 'a'), 'b'))
    expect(look(leftCard(folded, 'b', only('a')))).toBe('a folded of 1')
  })

  it('shows what a page opens in its place, unless the card is folded or shows another page', () => {
    const agent = openedByAgent(null, 'a')
    expect(look(openedByPage(agent, 'a', 'b', true))).toBe('b open of 2')
    expect(look(agentDone(openedByPage(agent, 'a', 'b', true), 'b', none))).toBe('b folded of 2')
    expect(look(openedByPage(agent, 'a', 'b', false))).toBe('a open of 2')
    expect(look(openedByPage(foldedByPerson(agent), 'a', 'b', true))).toBe('a folded of 2')
    expect(look(openedByPage(openedByPerson(agent, 'c'), 'a', 'b', true))).toBe('c open of 3')
  })

  it('takes a page back from its window without opening', () => {
    expect(look(keptInCard(null, 'a'))).toBe('a folded of 1')
    expect(look(keptInCard(openedByPerson(null, 'b'), 'a'))).toBe('b open of 2')
    expect(look(keptInCard(foldedByPerson(openedByPerson(null, 'b')), 'a'))).toBe('a folded of 2')
  })
})
