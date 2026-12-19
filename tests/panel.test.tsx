import { expect, mock, test } from 'claude-code/testing'

const PLAN = 'mcp__ccd_turn__update_plan'
const PANE = {
  plugin: 'painel-tasks',
  component: 'Pane',
  requestId: 'painel-tasks',
  props: {
    title: 'Tasks and quotas',
    isFocused: false,
    bodyColumns: 44,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const CODEX = { sessions: 2, total: 1_500_000, cached: 900_000, readAt: null, quota: { fiveHour: 88, week: 82 } }
const AGY = { gemini: { fiveHour: 98.8, week: 99 }, thirdParty: { fiveHour: 100, week: 30.8 } }
const OPENCODE = {
  ergo: { total: 3_300_000, cached: 3_100_000, usd: 0.415, monthUsd: 67.2, dailyUsd: [0, 12.8, 21.09, 0.42] },
  deepseek: { total: 28_000, cached: 0, usd: 0 },
  others: { total: 21_000, cached: 10_000, usd: 0 },
}
const CLAUDE_DAY = { total: 2_000_000, cached: 1_600_000 }

const engine = (on: any, opts: { isBroken?: () => boolean; messages?: unknown[]; onRun?: () => void } = {}) => {
  const clock = mock.clock(on)
  on('command.register', () => ({ value: { command: 'panel' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.messages', () => ({ value: opts.messages ?? [] }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { tokens: 136_000, window: 200_000, percent: 68 },
      rateLimits: [{ kind: 'five_hour', percentUsed: 41 }, { kind: 'seven_day', percentUsed: 90 }],
      cost: { usd: 1.84 },
    },
  }))
  on('process.run', (_: unknown, e: any) => {
    opts.onRun?.()
    const tool = e.argv[2]
    const data = { codex: CODEX, agy: AGY, opencode: OPENCODE, claude: CLAUDE_DAY }[tool as 'codex']
    const isBroken = opts.isBroken?.() ?? false

    return {
      value: {
        exitCode: isBroken ? 1 : 0,
        stdout: isBroken ? '' : JSON.stringify(data),
        stderr: '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    }
  })
  on('tool.call', (_: unknown, e: any) =>
    e.tool === 'TaskCreate' ? { result: { task: { id: '7', subject: e.subject } } } : { result: {} },
  )
  on('turn.complete', () => ({ text: '' }))

  return clock
}

const start = ($: any) => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
const items = ['Read', 'Write', 'Test'].map((content, i) => ({
  content,
  status: i === 0 ? 'in_progress' : 'pending',
}))

test('tasks, quotas and tokens show on every surface', async ($, on) => {
  const clock = engine(on)
  await start($)
  await (await $.ui.mount({ ...PANE, surface: 'desktop' })).unmount()
  await clock.advance(2_000)
  await ($ as any).tool.call({ tool: PLAN, items })
  await ($ as any).tool.call({ tool: PLAN, advance: true })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    for (const text of [/^1\/3$/, /✔ Read/, /● Write/, /○ Test/, /^59%$/, /^10%$/, /^88%$/, /^30%$/, /^68%$/, /^136K$/, /^1\.5M$/, /^900K$/, /^3\.3M$/, /^21K$/, /^1\.84$/, /^0\.4[12]$/, /^67\.20 of 35$/, /Peak: 21\.09 on day 3/, /pace to stay within 35/, /^1\.2M new/, /^48%$/, /^32%$/, /^2%$/, /^<1%$/, /^--$/]) {
      expect((await ui.find({ type: 'Text', text }))?.text ?? `missing ${text}`).toMatch(text)
    }
    await ui.unmount()
  }
})

test('done and start, TodoWrite and TaskCreate/TaskUpdate', async ($, on) => {
  engine(on)
  await start($)
  const call = ($ as any).tool.call
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const has = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined

  await call({ tool: PLAN, items })
  await call({ tool: PLAN, done: [1, 2], start: 3 })
  expect(await has(/✔ Write/)).toBe(true)
  expect(await has(/● Test/)).toBe(true)

  await call({ tool: 'TodoWrite', todos: [{ content: 'One', status: 'completed', activeForm: 'One' }] })
  expect(await has(/✔ One/)).toBe(true)

  await call({ tool: 'TaskCreate', subject: 'Two', description: '' })
  await call({ tool: 'TaskUpdate', taskId: '7', status: 'in_progress' })
  expect(await has(/● Two/)).toBe(true)
  await call({ tool: 'TaskUpdate', taskId: '7', status: 'deleted' })
  expect(await has(/Two/)).toBe(false)
})

test('rebuilds the list from the conversation on load', async ($, on) => {
  engine(on, {
    messages: [
      { role: 'assistant', text: '', toolUses: [{ tool: PLAN, input: { items }, result: 'ok', tool_use_id: 'a' }] },
      { role: 'assistant', text: '', toolUses: [{ tool: PLAN, input: { advance: true }, result: 'ok', tool_use_id: 'b' }] },
    ],
  })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /● Write/ }))?.text).toBe('● Write')
})

test('a failed reading keeps the last good one and says so', async ($, on) => {
  let isBroken = false
  const clock = engine(on, { isBroken: () => isBroken })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await clock.advance(2_000)
  isBroken = true
  await clock.advance(62_000)
  expect((await ui.find({ type: 'Text', text: /Codex \(!\)/ })) !== undefined).toBe(true)
  expect((await ui.find({ type: 'Text', text: /^88%$/ }))?.text).toBe('88%')
})

test('nothing is read while nobody sees the panel', async ($, on) => {
  let runs = 0
  const clock = engine(on, { onRun: () => (runs += 1) })
  await start($)
  await clock.advance(600_000)
  expect(runs).toBe(0)

  await $.ui.mount({ ...PANE, surface: 'desktop' })
  await clock.advance(2_000)
  expect(runs).toBe(4)
})

test('charts are drawings outside the terminal and text in it', async ($, on) => {
  const clock = engine(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await clock.advance(2_000)
  const svg: any = await ui.find({ type: 'Svg' })
  expect(svg !== undefined).toBe(true)
  await ui.unmount()

  const tty = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await tty.find({ type: 'Text', text: /█/ }))?.text).toBe('▁▅█▁')
})

test(
  'options set the language and the monthly alert',
  { options: { language: 'pt', monthlyAlertUsd: 80 } },
  async ($, on) => {
    const clock = engine(on)
    await start($)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await clock.advance(2_000)
    for (const text of [/^Cota livre$/, /^136 mil$/, /^67,20 de 80$/]) {
      expect((await ui.find({ type: 'Text', text }))?.text ?? `missing ${text}`).toMatch(text)
    }
  },
)
