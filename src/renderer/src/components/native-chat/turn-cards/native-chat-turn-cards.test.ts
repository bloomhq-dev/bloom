import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import { TooltipProvider } from '@/components/ui/tooltip'
import { NativeChatToolRun } from '../tools/runs/NativeChatToolRun'
import { NativeChatPersonHead } from './NativeChatSpeakerHead'
import type {
  NativeChatBlock,
  NativeChatMessage,
  NativeChatToolCallBlock
} from '#shared/native-chat/native-chat-types'
import {
  normalizeNativeChatAppearanceSettings,
  resetNativeChatAppearanceSettings,
  resolveNativeChatAppearanceSettings,
  type NativeChatStepsView
} from '#shared/native-chat/settings/native-chat-appearance-settings'
import type { NativeChatTranscriptSlotsInput } from '../conversation/slots/native-chat-transcript-input'
import {
  buildNativeChatTranscript,
  type NativeChatTranscriptSlot
} from '../conversation/slots/native-chat-transcript-slots'
import { nativeChatCallStartedAt, nativeChatCallState } from './native-chat-call-state'
import { nativeChatSlotIsCurrentStep, nativeChatStepState } from './native-chat-step-state'
import {
  closeNativeChatTurnCard,
  nativeChatTurnOpeningPlaces,
  nativeChatTurnWasInstant
} from './native-chat-turn-cards'

type Row = Pick<NativeChatMessage, 'id' | 'role' | 'blocks'> & { timestamp?: number }

const says = (id: string, text: string, role: 'user' | 'assistant' = 'assistant'): Row => ({
  id,
  role,
  blocks: [{ type: 'text', text }]
})
const runs = (
  id: string,
  state: 'completed' | 'failed' | 'running' = 'completed',
  name = 'Bash'
): Row => {
  const call: NativeChatBlock = {
    type: 'tool-call',
    name,
    input: { command: `echo ${id}` },
    callId: id,
    state
  }
  return {
    id,
    role: 'assistant',
    blocks:
      state === 'running'
        ? [call]
        : [call, { type: 'tool-result', output: id, callId: id, isError: state === 'failed' }]
  }
}
/** `marks`: one letter per task, c(ompleted), i(n progress), p(ending), f(ailed). */
const plans = (id: string, marks: string, state: 'completed' | 'failed' = 'completed'): Row => {
  const status: Record<string, string> = {
    c: 'completed',
    i: 'in_progress',
    p: 'pending',
    f: 'failed'
  }
  return {
    id,
    role: 'assistant',
    blocks: [
      {
        type: 'tool-call',
        name: 'update_steps',
        input: {
          steps: [...marks].map((mark, at) => ({
            title: `Task ${at + 1}`,
            status: status[mark]
          }))
        },
        callId: id,
        state
      }
    ]
  }
}

function transcript(
  rows: readonly Row[],
  view: NativeChatStepsView | null,
  over: Partial<NativeChatTranscriptSlotsInput> = {}
) {
  let turn: string | undefined
  const turnKeys = rows.map(({ id, role }) => (role === 'user' ? (turn = id) : (turn ??= 'opened')))
  const working = over.isWorking === true
  const time = { startedAt: 0, thinking: false }
  return buildNativeChatTranscript({
    messages: rows.map((row, at) => ({ timestamp: at, source: 'transcript' as const, ...row })),
    turnKeys,
    liveTurnKey: turn,
    receipts: new Map(),
    turnStatuses: {
      active: { ...time, workedSeconds: working ? null : 9 },
      completedByTurn: Object.fromEntries(
        turnKeys.map((key) => [key, { ...time, workedSeconds: 9 }])
      )
    },
    turnDiffs: new Map(),
    expandedTurnKeys: new Set(turnKeys),
    isWorking: false,
    lifecycleWorking: working,
    turnCards: view,
    ...over
  }).slots.flatMap((slot) => (slot.kind === 'message' ? [slot] : []))
}
type Slots = ReturnType<typeof transcript>
const drawnIds = (slots: Slots): string[] =>
  slots.filter((slot) => slot.drawsMessage).map((slot) => slot.message.id)
const cardOf = (slots: Slots) => slots.find((slot) => slot.turnCard)?.turnCard
const RUNNING = { isWorking: true }

const TASK = [
  says('ask', 'Fix it', 'user'),
  says('lead', 'I will fix it.'),
  plans('plan-1', 'ipp'),
  runs('read'),
  plans('plan-2', 'cip'),
  runs('edit')
]

describe('which cards a turn gets', () => {
  it('reads the plan of agents that send it as a document, and shows it once', () => {
    const plan: Row = {
      id: 'plan',
      role: 'system',
      blocks: [{ type: 'text', text: '- [x] Look\n- [~] Mend', presentation: 'plan-document' }]
    }
    const rows = [says('ask', 'Fix it', 'user'), plan, runs('read'), says('end', 'Done')]
    for (const view of ['simple', 'detailed'] as const) {
      const slots = transcript(rows, view)
      expect(cardOf(slots)?.plan?.tasks).toEqual([
        { content: 'Look', status: 'completed' },
        { content: 'Mend', status: 'in_progress' }
      ])
      expect(drawnIds(slots)).toEqual(['ask', 'read', 'end'])
    }
    expect(drawnIds(transcript(rows, null))).toContain('plan')
  })
  it('gives a plain answer none', () => {
    const slots = transcript([says('ask', 'Hi', 'user'), says('answer', 'Hello')], 'simple')
    expect(cardOf(slots)).toBeUndefined()
    expect(slots.some((slot) => slot.turnCardRow)).toBe(false)
    expect(slots.some((slot) => slot.turnHead)).toBe(true)
  })

  it('gives all its steps one clock: of the message above, and an hour once', () => {
    const start = new Date(2026, 11, 31, 23, 50).getTime()
    const minutes = (count: number): number => start + count * 60_000
    const rows = [
      says('ask', 'Go', 'user'),
      { ...says('lead', 'I will.'), timestamp: minutes(1) },
      { ...runs('one'), timestamp: minutes(2) },
      { ...says('said', 'Halfway.'), timestamp: minutes(3) },
      { ...runs('two'), timestamp: minutes(15) }
    ]
    const clocks = transcript(rows, 'detailed').flatMap(
      ({ turnCardRow }) => turnCardRow?.clock ?? []
    )
    expect(clocks.length).toBeGreaterThan(1)
    expect(new Set(clocks).size).toBe(1)
    expect(clocks[0]?.messageAt).toBe(minutes(1))
    expect(clocks[0]?.hours.map((at) => new Date(at).getHours())).toEqual([23, 0])
  })

  it('gives work without a task list an Execution card and no plan', () => {
    const slots = transcript(
      [says('ask', 'Go', 'user'), runs('one'), runs('bad', 'failed')],
      'simple'
    )
    expect(cardOf(slots)).toMatchObject({ steps: 2, failed: 1, plan: null })
  })

  it('shows the newest task list, and does not count its updates as steps', () => {
    const card = cardOf(transcript(TASK, 'simple'))
    expect(card).toMatchObject({ steps: 2, failed: 0, latest: true })
    expect(card?.plan?.tasks.map(({ status }) => status)).toEqual([
      'completed',
      'in_progress',
      'pending'
    ])
  })

  it('does not take a refused task list for the plan, and counts the refusal', () => {
    const refused = plans('refused', 'cc')
    refused.blocks.push({ type: 'tool-result', output: 'no', callId: 'refused', isError: true })
    const rows = [says('ask', 'Go', 'user'), plans('plan', 'ip'), refused, says('end', 'Done')]
    const card = cardOf(transcript(rows, 'simple'))
    expect(card).toMatchObject({ steps: 0, failed: 1 })
    expect(card?.plan?.tasks.map(({ status }) => status)).toEqual(['in_progress', 'pending'])
    expect(drawnIds(transcript(rows, 'simple'))).toContain('refused')
  })

  it('gives a turn that only kept a list nothing to unfold in Simple', () => {
    const rows = [says('ask', 'Plan it', 'user'), plans('plan', 'pp'), says('end', 'Planned')]
    const folds = (view: NativeChatStepsView) =>
      cardOf(transcript(rows, view, { expandedTurnKeys: new Set() }))?.folds
    expect(folds('simple')).toBe(false)
    expect(folds('detailed')).toBe(true)
  })

  it('shows only the Plan card for a turn that only sent its list as a document', () => {
    const plan: Row = {
      id: 'plan',
      role: 'system',
      blocks: [{ type: 'text', text: '- [ ] Look', presentation: 'plan-document' }]
    }
    const rows = [says('ask', 'Plan it', 'user'), plan, says('end', 'Planned')]
    expect(cardOf(transcript(rows, 'detailed'))).toMatchObject({ executes: false })
    const [name, words] = transcript(
      [says('ask', 'Plan it', 'user'), says('lead', 'I will plan.'), plan, says('end', 'Planned')],
      'simple'
    )
    expect(name!.status).toBeDefined()
    expect(words).toMatchObject({ status: undefined, turnCard: { executes: false } })
    // Without a recorded time the plan still has its card.
    const untimed = transcript([says('ask', 'Plan it', 'user'), plan], 'detailed', {
      turnStatuses: { active: null, completedByTurn: {} }
    })
    expect(cardOf(untimed)?.plan?.tasks).toHaveLength(1)
  })

  it('keeps the running card whole while a new message waits for its turn', () => {
    const rows = [...TASK, says('next', 'And this', 'user')]
    const slots = transcript(rows, 'simple', { ...RUNNING, liveTurnKey: 'ask' })
    expect(cardOf(slots)).toMatchObject({ latest: true, running: true })
    expect(cardOf(slots)?.plan?.tasks).toHaveLength(3)
    const edit = (slot: NativeChatTranscriptSlot) =>
      slot.kind === 'message' && slot.message.id === 'edit' && slot.turnCardRow?.last === true
    expect(closeNativeChatTurnCard(slots).some(edit)).toBe(true)
    // The live tail closes it once the waiting message is drawn apart.
    expect(closeNativeChatTurnCard(slots.slice(0, -1)).some(edit)).toBe(false)
  })

  it('leaves the other looks as they are', () => {
    const slots = transcript(TASK, null)
    expect(slots.some((slot) => slot.turnCard || slot.turnCardRow || slot.turnHead)).toBe(false)
  })
})

describe('the two versions of the steps', () => {
  it('drops only the task list updates from Simple', () => {
    expect(drawnIds(transcript(TASK, 'detailed'))).toEqual(TASK.map(({ id }) => id))
    expect(drawnIds(transcript(TASK, 'simple'))).toEqual(['ask', 'lead', 'read', 'edit'])
  })

  it('counts and groups the same work in both', () => {
    const [simple, detailed] = (['simple', 'detailed'] as const).map((view) => {
      const slots = transcript(TASK, view)
      const { steps, failed, plan } = cardOf(slots)!
      return { steps, failed, plan, runs: slots.filter((slot) => slot.workRun).length }
    })
    expect(simple).toEqual(detailed)
  })

  it('keeps failures in Simple: a failed call, a failed update and a task that failed', () => {
    const rows = [
      says('ask', 'Go', 'user'),
      plans('plan-1', 'ip'),
      plans('refused', 'ci', 'failed'),
      plans('task-failed', 'fi'),
      plans('plan-2', 'fc'),
      runs('bad', 'failed')
    ]
    expect(drawnIds(transcript(rows, 'simple'))).toEqual(['ask', 'refused', 'task-failed', 'bad'])
  })

  it('shows a helper once in Simple, as the current step while it works', () => {
    const rows: Row[] = [
      says('ask', 'Go', 'user'),
      runs('start', 'running', 'Agent'),
      {
        id: 'helper',
        role: 'assistant',
        blocks: [
          {
            type: 'subagent-group',
            groupId: 'g',
            agents: [{ id: 'a', label: 'Read the code', state: 'working' }]
          }
        ]
      }
    ]
    expect(drawnIds(transcript(rows, 'detailed', RUNNING))).toEqual(['ask', 'start', 'helper'])
    const closed = [...rows, says('end', 'Done')]
    expect(drawnIds(transcript(closed, 'simple', { expandedTurnKeys: new Set() }))).toEqual([
      'ask',
      'helper',
      'end'
    ])
    const simple = transcript(rows, 'simple', RUNNING)
    expect(drawnIds(simple)).toEqual(['ask', 'helper'])
    expect(nativeChatSlotIsCurrentStep(simple.at(-1), undefined)).toBe(true)
  })

  it('names the current task on the running row, once', () => {
    for (const view of ['simple', 'detailed'] as const) {
      const slots = transcript([...TASK, runs('test', 'running')], view, RUNNING)
      const last = slots.at(-1)!
      expect(last.turnCardRow?.underWay?.map(({ content }) => content)).toEqual(['Task 2'])
      expect(slots.filter((slot) => nativeChatSlotIsCurrentStep(slot, undefined))).toEqual([last])
      expect(last.turnCardRow?.last).toBe(false)
    }
  })

  it('leaves the current task to the tail while no row runs', () => {
    const slots = transcript([...TASK, plans('plan-3', 'cci')], 'detailed', RUNNING)
    expect(nativeChatSlotIsCurrentStep(slots.at(-1), undefined)).toBe(false)
  })

  it('keeps the card whole when a turn without a prompt opens on its task list', () => {
    const slots = transcript([plans('plan-1', 'ip'), runs('read')], 'simple')
    const [head, step] = slots
    expect(head).toMatchObject({ drawsMessage: false, turnCard: { above: false, closed: false } })
    expect(step!.turnCardRow).toMatchObject({ first: false, last: true })
  })

  it('keeps the changed files of a turn that ends on its task list', () => {
    const diff = { files: [], added: 1, removed: 0, truncated: false }
    const slots = transcript([...TASK, plans('plan-3', 'ccc')], 'simple', {
      turnDiffs: new Map([['ask', diff]])
    })
    expect(slots.at(-1)).toMatchObject({ drawsMessage: false, turnDiff: diff })
    expect(slots.at(-2)!.turnCardRow?.last).toBe(true)
  })
})

describe('a turn that starts without a prompt', () => {
  /** From top to bottom: the agent's name, each row's words or work, and the card's head. */
  const drawnOrder = (slots: Slots): string[] =>
    slots.flatMap((slot) => {
      const { over, under } = nativeChatTurnOpeningPlaces(slot)
      const opening = (part: typeof over): string[] => [
        ...(slot.turnHead && (part === 'whole' || part === 'agent') ? ['name'] : []),
        ...(slot.turnCard && (part === 'whole' || part === 'cards') ? ['head'] : [])
      ]
      return [
        ...opening(over),
        ...(slot.drawsMessage ? [`${slot.message.id}${slot.turnCardRow ? '*' : ''}`] : []),
        ...opening(under)
      ]
    })
  const WOKEN = [says('words', 'It ended.'), runs('look'), says('end', 'All good')]

  it('draws the card whole under the first words, running or finished, open or folded', () => {
    expect(drawnOrder(transcript(WOKEN, 'simple'))).toEqual([
      'name',
      'words',
      'head',
      'look*',
      'end'
    ])
    expect(drawnOrder(transcript(WOKEN.slice(0, 2), 'simple', RUNNING))).toEqual([
      'name',
      'words',
      'head',
      'look*'
    ])
    const folded = transcript(WOKEN, 'simple', {
      expandedTurnKeys: new Set(),
      foldedCards: new Set(['opened'])
    })
    expect(drawnOrder(folded)).toEqual(['name', 'words', 'head', 'end'])
    expect(cardOf(folded)?.closed).toBe(true)
  })

  it('keeps later words in the card, and several first words over it', () => {
    const rows = [
      says('words', 'It ended.'),
      says('more', 'I look.'),
      runs('look'),
      says('between', 'One more.'),
      runs('again'),
      says('end', 'All good')
    ]
    expect(drawnOrder(transcript(rows, 'simple'))).toEqual([
      'name',
      'words',
      'more',
      'head',
      'look*',
      'between*',
      'again*',
      'end'
    ])
  })

  it('draws work without words under the head, and words without work without one', () => {
    expect(drawnOrder(transcript([runs('look'), says('end', 'Done')], 'simple'))).toEqual([
      'name',
      'head',
      'look*',
      'end'
    ])
    expect(drawnOrder(transcript([says('words', 'It ended.')], 'simple'))).toEqual([
      'name',
      'words'
    ])
  })

  it('draws a turn with a prompt in the same order', () => {
    expect(drawnOrder(transcript([says('ask', 'Go', 'user'), ...WOKEN], 'simple'))).toEqual([
      'ask',
      'name',
      'words',
      'head',
      'look*',
      'end'
    ])
  })
})

describe('one group of calls without a plan, drawn', () => {
  const BLOCKS = [runs('one'), runs('two', 'failed'), runs('three')].flatMap(({ blocks }) => blocks)
  afterEach(() => vi.restoreAllMocks())
  const drawn = (steps: NativeChatStepsView): string => {
    // Drawing to text reads the store's first state.
    vi.spyOn(useAppStore, 'getInitialState').mockReturnValue({
      ...useAppStore.getState(),
      settings: {
        ...getDefaultSettings('/home/test'),
        experimentalUnifiedSidebar: true,
        experimentalBloodSidebar: true,
        nativeChatAppearance: { steps }
      }
    })
    return renderToStaticMarkup(
      createElement(NativeChatToolRun, { blocks: BLOCKS, expandSignal: false })
    )
  }

  it('is one line in Simple and a line with a result for every call in Detailed', () => {
    const [simple, detailed] = [drawn('simple'), drawn('detailed')]
    expect(simple).toContain('Ran 3 commands')
    expect(simple).toContain('1 failed')
    expect(simple).not.toContain('echo two')
    expect(detailed).not.toContain('Ran 3 commands')
    for (const id of ['one', 'two', 'three']) {
      expect(detailed).toContain(`echo ${id}`)
    }
    expect(detailed.match(/data-native-chat-call-state="\w+"/g)).toEqual([
      'data-native-chat-call-state="done"',
      'data-native-chat-call-state="failed"',
      'data-native-chat-call-state="done"'
    ])
    // Nobody said how long they took.
    expect(detailed.replace(/<[^>]*>/g, ' ')).not.toMatch(/\d/)
  })
})

describe('folding the Execution card', () => {
  const FOLDED = { expandedTurnKeys: new Set<string>(), foldedCards: new Set(['ask']) }
  const asks = (id: string): Row => ({
    id,
    role: 'assistant',
    blocks: [
      {
        type: 'tool-call',
        name: 'AskUserQuestion',
        input: { questions: [{ question: 'Which one?', options: [{ label: 'A' }] }] },
        callId: id,
        state: 'running'
      }
    ]
  })

  it('starts open, running or finished, and stays so as steps arrive', () => {
    const open = { expandedTurnKeys: new Set<string>(), foldedCards: new Set<string>() }
    expect(drawnIds(transcript([...TASK, says('end', 'Done')], 'simple', open))).toEqual([
      'ask',
      'lead',
      'read',
      'edit',
      'end'
    ])
    for (const rows of [TASK, [...TASK, runs('test', 'running')]]) {
      expect(cardOf(transcript(rows, 'simple', { ...open, ...RUNNING }))).toMatchObject({
        folds: true,
        folded: false
      })
      expect(drawnIds(transcript(rows, 'simple', { ...FOLDED, ...RUNNING }))).toEqual([
        'ask',
        'lead'
      ])
    }
  })

  it('keeps the answer, the counts and the call it is at', () => {
    const rows = [...TASK, runs('bad', 'failed')]
    const finished = transcript([...rows, says('end', 'Done')], 'detailed', FOLDED)
    expect(drawnIds(finished)).toEqual(['ask', 'lead', 'end'])
    expect(cardOf(finished)).toMatchObject({ steps: 3, failed: 1, folded: true, closed: true })
    expect(cardOf(finished)?.now).toBeUndefined()
    const running = transcript([...rows, runs('test', 'running')], 'simple', {
      ...FOLDED,
      ...RUNNING
    })
    expect(cardOf(running)?.now?.callId).toBe('test')
  })

  it('leaves a question that waits under the folded head', () => {
    const slots = transcript([...TASK, asks('question')], 'simple', { ...FOLDED, ...RUNNING })
    expect(drawnIds(slots)).toEqual(['ask', 'lead', 'question'])
    expect(slots.at(-1)?.turnCardRow).toMatchObject({ first: false, last: true })
    expect(cardOf(slots)).toMatchObject({ folded: true, closed: false })
  })
})

describe('a call that runs', () => {
  const callOf = (row: Row): NativeChatToolCallBlock => {
    const [block] = row.blocks
    if (block?.type !== 'tool-call') {
      throw new Error('no call')
    }
    return block
  }

  it('is over as soon as it ended, also while its turn works on', () => {
    const states = (['running', 'completed', 'failed'] as const).map((state) => {
      const slot = transcript([says('ask', 'Go', 'user'), runs('one', state)], 'simple', RUNNING)
      return nativeChatStepState(slot.at(-1)!, undefined)
    })
    expect(states).toEqual(['running', 'done', 'failed'])
    const stopped: NativeChatToolCallBlock = {
      ...callOf(runs('one')),
      state: 'failed',
      endedAs: 'interrupted'
    }
    expect(nativeChatCallState(stopped, undefined, true)).toBe('stopped')
    expect(nativeChatCallState(callOf(runs('one', 'running')), undefined, false)).toBeNull()
    // Claude reports a stopped command as an error.
    const cut = runs('cut', 'failed')
    cut.blocks[1] = {
      type: 'tool-result',
      output: 'Exit code 137\n[Request interrupted by user for tool use]',
      callId: 'cut',
      isError: true
    }
    const slots = transcript([says('ask', 'Go', 'user'), runs('one'), cut], 'simple')
    expect(nativeChatStepState(slots.at(-1)!, undefined)).toBe('stopped')
    expect(cardOf(slots)).toMatchObject({ steps: 2, failed: 0 })
  })

  it('counts from its own start, not from the first call of its group', () => {
    const rows = [says('ask', 'Go', 'user'), runs('one'), runs('two', 'running')]
    const group = transcript(rows, 'simple', RUNNING).at(-1)!
    expect(group.workRun).toHaveLength(2)
    expect(nativeChatCallStartedAt(callOf(rows[2]!), group.workRun!)).toBe(2)
  })
})

describe('the stored choice', () => {
  it('is Simple until Detailed is saved, and ignores values it cannot name', () => {
    expect(resolveNativeChatAppearanceSettings(undefined).steps).toBe('simple')
    expect(resolveNativeChatAppearanceSettings({ steps: 'detailed' }).steps).toBe('detailed')
    expect(resolveNativeChatAppearanceSettings({ steps: 'tiny' }).steps).toBe('simple')
  })

  it('survives a save beside the other chat settings', () => {
    const saved = normalizeNativeChatAppearanceSettings({ width: 'wide', steps: 'detailed' })
    expect(JSON.parse(JSON.stringify(saved))).toEqual({ width: 'wide', steps: 'detailed' })
    expect(resetNativeChatAppearanceSettings(saved)).toBeUndefined()
  })
})

it('leaves the time out only for a turn that took none and went well', () => {
  const time = { startedAt: 0, thinking: false }
  expect(nativeChatTurnWasInstant({ ...time, workedSeconds: 0 })).toBe(true)
  expect(nativeChatTurnWasInstant({ ...time, workedSeconds: 1 })).toBe(false)
  expect(nativeChatTurnWasInstant({ ...time, workedSeconds: 0, verdict: 'failure' })).toBe(false)
  expect(nativeChatTurnWasInstant({ ...time, workedSeconds: null })).toBe(false)
})

it('shortens the time, not the name You, when a narrow chat has no room for both', () => {
  const markup = renderToStaticMarkup(
    createElement(
      TooltipProvider,
      null,
      createElement(NativeChatPersonHead, { timestamp: Date.UTC(2026, 0, 2) })
    )
  )
  const name = /<span class="([^"]*)">You<\/span>/.exec(markup)?.[1]?.split(' ')
  const time = /<time [^>]*class="([^"]*)"/.exec(markup)?.[1]?.split(' ')
  expect(name).toContain('shrink-0')
  expect(name).not.toContain('truncate')
  expect(time).toEqual(expect.arrayContaining(['min-w-0', 'truncate']))
})
