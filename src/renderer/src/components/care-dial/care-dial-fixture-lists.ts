// Made-up lists for the pictures of the chat's model menu.
import type { AgentPickerEntry } from '#shared/agent-launch/picker/agent-launch-picker'

export type Model = readonly [id: string, name: string, line?: string]

export const LISTS = {
  claude: [
    ['claude-opus-5-6', 'Opus 5.6', 'Best for everyday, complex tasks'],
    ['claude-sonnet-5-6', 'Sonnet 5.6', 'Efficient for routine tasks'],
    ['claude-haiku-5-5', 'Haiku 5.5', 'Fastest for quick answers'],
    ['claude-fable-5-2', 'Fable 5.2', 'Most capable for the hardest, longest-running tasks'],
    ['claude-opus-5-5', 'Opus 5.5']
  ],
  codex: [
    ['gpt-6.2-sol', 'GPT-6.2-Sol', 'Strong model for everyday coding'],
    ['gpt-6.1-terra', 'GPT-6.1-Terra', 'Balanced for everyday work'],
    ['gpt-6-luna', 'GPT-6-Luna', 'Fast and affordable']
  ],
  opencode: [
    ['relace/deepseek-ai/DeepSeek-V4.1-Flash-1214', 'Relace / DeepSeek V4.1 Flash 1214'],
    [
      'vercel-token-pass/deepseek/deepseek-v4.1-flash-1214',
      'Vercel Token Pass / DeepSeek V4.1 Flash 1214'
    ],
    ['routerplus/deepseek-v4.1-flash-1214', 'RouterPlus / DeepSeek V4.1 Flash 1214'],
    ['opencode-go/deepseek-v4.1-flash', 'OpenCode Go / DeepSeek V4.1 Flash']
  ],
  grok: [['grok-5', 'Grok 5']]
} satisfies Record<string, readonly Model[]>
export type Agent = keyof typeof LISTS

const NAMES: Record<Agent, string> = {
  claude: 'Claude',
  codex: 'Codex',
  opencode: 'OpenCode',
  grok: 'Grok'
}
export const MANY: readonly Model[] = [
  'DeepSeek V4.1 Flash',
  'DeepSeek V4.1 Pro',
  'Qwen 4 Coder',
  'Kimi K3',
  'GLM 5.2',
  'MiniMax M3'
].flatMap((name) =>
  [
    ['opencode-go', 'OpenCode Go'],
    ['relace', 'Relace'],
    ['vercel-token-pass', 'Vercel Token Pass'],
    ['routerplus', 'RouterPlus'],
    ['openrouter', 'OpenRouter']
  ].map(([id, provider]): Model => [
    `${id}/${name.toLowerCase().replaceAll(' ', '-')}`,
    `${provider} / ${name}`
  ])
)

/** As the makers list them: Haiku has one level, and Grok three. */
export const levelsOf = (agent: Agent, model: string) =>
  agent === 'opencode' || model === 'claude-haiku-5-5'
    ? []
    : agent === 'grok'
      ? LEVELS.slice(0, 3)
      : LEVELS

const LABEL_ULTRACODE = 'Ultracode'
const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'].map((value) => ({
  value,
  label: value === 'xhigh' ? 'XHigh' : value.charAt(0).toUpperCase() + value.slice(1)
}))

export const entryOf = (
  agent: Agent,
  models: readonly Model[] = LISTS[agent]
): AgentPickerEntry => ({
  agent,
  label: NAMES[agent],
  rows: [],
  surfaces: ['chat'],
  defaultSurface: 'chat',
  terminal: {},
  structured: {},
  catalog: {
    origin: 'probe',
    fetchedAt: 1,
    models: models.map(([id, label, description], index) => ({
      id,
      label,
      ...(description ? { description } : {}),
      isDefault: index === 0,
      efforts: levelsOf(agent, id),
      ...(agent === 'claude'
        ? {
            supportsFastMode: true,
            chatEfforts: [{ value: 'ultracode', label: LABEL_ULTRACODE }],
            ultracodeAtAnyLevel: true as const
          }
        : {})
    }))
  },
  catalogRead: 'settled'
})
export const AGENTS = ['claude', 'codex', 'opencode', 'grok'] as const
