import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionUsage } from 'claude-code'

import type {
  AgyUsage,
  ClaudeDay,
  ClaudeUsage,
  CodexUsage,
  OpenCodeUsage,
  Quota,
  Source,
  Task,
} from '../types'
import { donutSvg, HUE, lineSvg, sparkline } from './charts'
import { applyTool, completeCurrent, isTaskTool } from './tasks'
import { textFor } from './text'

const PANE = 'painel-tasks'
const TICK = 2_000
const DEFAULT_ALERT_USD = 35

const tasks = atom({ plugin: 'painel-tasks', key: 'tasks' } as const, [], { shape: 'tasks-1' })
const claude = atom({ plugin: 'painel-tasks', key: 'claude' } as const, null, { shape: 'claude-1' })
const codex = atom({ plugin: 'painel-tasks', key: 'codex' } as const, { data: null, isFailed: false }, { shape: 'codex-1' })
const agy = atom({ plugin: 'painel-tasks', key: 'agy' } as const, { data: null, isFailed: false }, { shape: 'agy-1' })
const opencode = atom({ plugin: 'painel-tasks', key: 'opencode' } as const, { data: null, isFailed: false }, { shape: 'opencode-4' })
const claudeDay = atom({ plugin: 'painel-tasks', key: 'claudeDay' } as const, { data: null, isFailed: false }, { shape: 'claude-day-1' })

type Tool = 'codex' | 'agy' | 'opencode' | 'claude'

// Seconds between readings of each tool.
const PERIOD: Record<Tool, number> = { codex: 60, opencode: 120, agy: 300, claude: 120 }

const collect = async <T,>(
  $: EngineInterface,
  tool: Tool,
  isForced: boolean,
): Promise<T | null> => {
  try {
    const ran = await $.process.run(
      ['node', `${$.plugin.root}/scripts/collect.mjs`, tool, isForced ? '0' : String(PERIOD[tool] - 5)],
      { timeoutMs: 50_000 },
    )

    return ran.exitCode === 0 ? (JSON.parse(ran.stdout) as T) : null
  } catch {
    return null
  }
}

// On a failure the last good reading stays on screen, marked.
const settle = <T,>(old: Source<T>, data: T | null): Source<T> =>
  data === null ? { data: old.data, isFailed: true } : { data, isFailed: false }

const readCodex = async ($: EngineInterface, isForced = false) => {
  const data = await collect<CodexUsage>($, 'codex', isForced)
  await update($, codex, old => settle(old, data))
}
const readAgy = async ($: EngineInterface, isForced = false) => {
  const data = await collect<AgyUsage>($, 'agy', isForced)
  await update($, agy, old => settle(old, data))
}
const readOpenCode = async ($: EngineInterface, isForced = false) => {
  const data = await collect<OpenCodeUsage>($, 'opencode', isForced)
  await update($, opencode, old => settle(old, data))
}
const readClaudeDay = async ($: EngineInterface, isForced = false) => {
  const data = await collect<ClaudeDay>($, 'claude', isForced)
  await update($, claudeDay, old => settle(old, data))
}
const readAll = ($: EngineInterface) =>
  Promise.all([readCodex($, true), readAgy($, true), readOpenCode($, true), readClaudeDay($, true)])

const claudeOf = (
  usage: Pick<SessionUsage, 'context' | 'rateLimits' | 'cost'>,
): ClaudeUsage => {
  const free = (kind: string) => {
    const limit = usage.rateLimits.find(one => one.kind === kind)

    return limit === undefined ? null : Math.max(0, 100 - limit.percentUsed)
  }

  return {
    contextPercent: usage.context.percent ?? null,
    contextTokens: usage.context.tokens ?? null,
    quota: { fiveHour: free('five_hour'), week: free('seven_day') },
    usd: usage.cost?.usd ?? null,
  }
}

// Loaded in the middle of a session, rebuilds the list from the conversation.
const replay = async ($: EngineInterface): Promise<Task[]> => {
  const rows = await $.session.messages()

  if (!Array.isArray(rows)) {
    return []
  }

  let list: Task[] = []

  for (const use of rows.flatMap(row => row.toolUses)) {
    if (isTaskTool(use.tool) && use.isError !== true) {
      list = applyTool(list, use.tool, use.input as Record<string, unknown>, use.result)
    }
  }

  return list
}

const percent = (value: number | null): string =>
  value === null ? '--' : `${Math.floor(value)}%`
const colorOf = (value: number | null): string | undefined =>
  value === null ? undefined : value < 15 ? 'error' : value < 35 ? 'warning' : 'success'

const MARK = { completed: '✔', in_progress: '●', pending: '○' } as const

export const register: Register = (on, options) => {
  const text = textFor(options.language)
  const alertUsd =
    typeof options.monthlyAlertUsd === 'number' && options.monthlyAlertUsd > 0
      ? options.monthlyAlertUsd
      : DEFAULT_ALERT_USD

  // Quotas are read only once someone sees the panel, so unattended sessions
  // (`claude -p`, scheduled ones) spend nothing on it.
  let isDrawn = false

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'panel',
      aliases: ['painel'],
      description: text.commandDescription,
    })
    void $.ui.open({ id: PANE, title: text.title, columns: 44 })

    const started = await next(e)

    const usage = await $.session.usage()
    await update($, claude, () => claudeOf(usage))

    if ((await read($, tasks)).length === 0) {
      const list = await replay($)
      await update($, tasks, now => (now.length === 0 ? list : now))
    }

    const due: Record<Tool, number> = { codex: 0, opencode: 0, agy: 0, claude: 0 }
    $.clock.every(TICK, async () => {
      if (!isDrawn) {
        return
      }

      const now = await $.clock.now()
      const isDue = (tool: Tool) => {
        if (now < due[tool]) {
          return false
        }

        due[tool] = now + PERIOD[tool] * 1000

        return true
      }

      if (isDue('codex')) void readCodex($)
      if (isDue('opencode')) void readOpenCode($)
      if (isDue('agy')) void readAgy($)
      if (isDue('claude')) void readClaudeDay($)
    })

    return started
  })

  on('command.run', { command: 'panel' }, async $ => {
    await $.ui.open({ id: PANE, title: text.title, columns: 44 })

    return { text: text.opened }
  })

  on('session.measure', async ($, e, next) => {
    await update($, claude, () => claudeOf(e))

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const ran = await next(e)

    if (e.agentId === undefined && isTaskTool(e.tool) && ran.deny === undefined && !ran.isError) {
      const input = e as unknown as Record<string, unknown>
      await update($, tasks, list => applyTool(list, e.tool, input, ran.result))
    }

    return ran
  })

  // The app checks off the last step when a turn ends well; the panel follows.
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined && e.reason === 'answer') {
      await update($, tasks, list =>
        list.some(t => t.status === 'pending') ? list : completeCurrent(list),
      )
    }

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    isDrawn = true
    const { Box, Button, Text } = $.ui.resolve(e)
    const drawing = (source: string, alt: string) => {
      if (e.surface === 'terminal') {
        return null
      }

      const { Svg } = $.ui.resolve(e)

      return <Svg source={source} alt={alt} />
    }
    const list = await read($, tasks)
    const cl = await read($, claude)
    const cx = await read($, codex)
    const ag = await read($, agy)
    const oc = await read($, opencode)
    const cd = await read($, claudeDay)
    const done = list.filter(t => t.status === 'completed').length

    const ergo = oc.data?.ergo ?? null
    const others = oc.data?.others ?? null
    const hasFailure = cx.isFailed || ag.isFailed || oc.isFailed || cd.isFailed

    type Cell = { text: string; color?: string | undefined }
    type Row = { name: string; cells: Cell[]; isFailed?: boolean }

    // A header and rows: the first column stretches, the others align right.
    const table = (title: string, columns: string[], width: number, rows: Row[]) => (
      <Box
        flexDirection="column"
        borderStyle="round"
        borderDimColor
        paddingX={1}
        marginTop={1}
      >
        <Box flexDirection="row">
          <Box flexGrow={1}>
            <Text bold>{title}</Text>
          </Box>
          {columns.map(column => (
            <Box width={width} justifyContent="flex-end">
              <Text dimColor>{column}</Text>
            </Box>
          ))}
        </Box>
        {rows.map(row => (
          <Box flexDirection="row">
            <Box flexGrow={1}>
              <Text>{row.isFailed ? `${row.name} (!)` : row.name}</Text>
            </Box>
            {row.cells.map(cell => (
              <Box width={width} justifyContent="flex-end">
                <Text tabular color={cell.color}>
                  {cell.text}
                </Text>
              </Box>
            ))}
          </Box>
        ))}
      </Box>
    )
    const quotaCells = (quota: Quota | undefined): Cell[] =>
      [quota?.fiveHour ?? null, quota?.week ?? null].map(value => ({
        text: percent(value),
        color: colorOf(value),
      }))
    const tokenCells = (data: { total: number; cached: number } | null): Cell[] =>
      data === null
        ? [{ text: '--' }, { text: '--' }]
        : [{ text: text.compact(data.total) }, { text: text.compact(data.cached) }]

    const card = (title: string, note: string, body: JSX.Element) => (
      <Box flexDirection="column" borderStyle="round" borderDimColor paddingX={1} marginTop={1}>
        <Text bold>{title}</Text>
        <Text dimColor>{note}</Text>
        {body}
      </Box>
    )

    const lineChart = (days: number[]) => {
      const now = new Date()
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
      const pace = alertUsd / lastDay
      const peak = Math.max(...days)
      const peakDay = days.indexOf(peak) + 1
      const summary = text.peak(text.amount(peak), peakDay, text.amount(days.at(-1) ?? 0))

      return card(
        text.ergoDaily,
        summary,
        <Box flexDirection="column">
          {e.surface === 'terminal' ? (
            <Text color={HUE.ergo}>{sparkline(days)}</Text>
          ) : (
            drawing(lineSvg(days, lastDay, pace), `${text.ergoDailyAlt} ${summary}`)
          )}
          <Box flexDirection="row" justifyContent="space-between">
            <Text dimColor>{`${text.day} 1`}</Text>
            <Text dimColor>{`${text.day} ${e.surface === 'terminal' ? days.length : lastDay}`}</Text>
          </Box>
          <Text dimColor>{`${e.surface === 'terminal' ? '' : '- - '}${text.pace(String(alertUsd), text.amount(pace))}`}</Text>
        </Box>,
      )
    }

    const donutChart = () => {
      // null: the tool reports no token count (agy only shows its quota).
      const fresh = (data: { total: number; cached: number } | null | undefined) =>
        data == null ? null : Math.max(0, data.total - data.cached)
      const rows = [
        { name: 'Claude', value: fresh(cd.data), color: HUE.claude },
        { name: 'Codex', value: fresh(cx.data), color: HUE.codex },
        { name: 'Ergo', value: fresh(ergo), color: HUE.ergo },
        { name: 'agy', value: null, color: HUE.agy },
        { name: 'DeepSeek', value: fresh(oc.data?.deepseek), color: HUE.deepseek },
        { name: text.others, value: fresh(others), color: HUE.others },
      ].filter(row => row.name !== text.others || (row.value ?? 0) > 0)
      const slices = rows.map(row => ({ ...row, value: row.value ?? 0 }))
      const total = slices.reduce((sum, slice) => sum + slice.value, 0)

      if (total === 0) {
        return null
      }

      const share = (value: number | null) => {
        if (value === null) {
          return '--'
        }
        const part = (value / total) * 100

        return value > 0 && part < 1 ? '<1%' : `${Math.round(part)}%`
      }

      return card(
        text.split,
        text.newTokens(text.compact(total)),
        <Box flexDirection="row" alignItems="center" columnGap={2}>
          {e.surface !== 'terminal' &&
            drawing(
              donutSvg(slices),
              slices.map(slice => `${slice.name} ${share(slice.value)}`).join(', '),
            )}
          <Box flexDirection="column" flexGrow={1}>
            {rows.map(slice => (
              <Box flexDirection="row">
                <Text color={slice.color}>{'■ '}</Text>
                <Box flexGrow={1}>
                  <Text>{slice.name}</Text>
                </Box>
                <Text tabular>{share(slice.value)}</Text>
              </Box>
            ))}
          </Box>
        </Box>,
      )
    }

    return (
      <Box flexDirection="column" paddingX={1}>
        <Box flexDirection="column" borderStyle="round" borderDimColor paddingX={1}>
          <Box flexDirection="row">
            <Box flexGrow={1}>
              <Text bold>Tasks</Text>
            </Box>
            <Text dimColor>{`${done}/${list.length}`}</Text>
          </Box>
          {list.length === 0 && <Text dimColor>{text.noTasks}</Text>}
          {list.map(task => (
            <Text
              bold={task.status === 'in_progress'}
              dimColor={task.status === 'completed'}
              color={task.status === 'in_progress' ? 'warning' : undefined}
            >
              {`${MARK[task.status]} ${task.text}`}
            </Text>
          ))}
        </Box>

        {table(text.quota, ['5h', text.week], 8, [
          { name: 'Claude', cells: quotaCells(cl?.quota) },
          { name: 'Codex', cells: quotaCells(cx.data?.quota), isFailed: cx.isFailed },
          { name: 'agy Gemini', cells: quotaCells(ag.data?.gemini), isFailed: ag.isFailed },
          { name: 'agy Claude/GPT', cells: quotaCells(ag.data?.thirdParty), isFailed: ag.isFailed },
        ])}

        {table(text.tokensToday, [text.total, text.cache], 9, [
          { name: 'Claude', cells: tokenCells(cd.data), isFailed: cd.isFailed },
          { name: 'Codex', cells: tokenCells(cx.data), isFailed: cx.isFailed },
          { name: 'Ergo', cells: tokenCells(ergo), isFailed: oc.isFailed },
          { name: 'DeepSeek', cells: tokenCells(oc.data?.deepseek ?? null), isFailed: oc.isFailed },
          ...((others?.total ?? 0) > 0
            ? [{ name: text.otherModels, cells: tokenCells(others), isFailed: oc.isFailed }]
            : []),
        ])}

        {table(text.spend, ['US$'], 16, [
          { name: text.claudeSession, cells: [{ text: cl?.usd == null ? '--' : text.amount(cl.usd) }] },
          { name: text.ergoToday, cells: [{ text: ergo === null ? '--' : text.amount(ergo.usd) }] },
          {
            name: text.ergoMonth,
            cells: [
              ergo === null
                ? { text: '--' }
                : {
                    text: `${text.amount(ergo.monthUsd)} ${text.of} ${alertUsd}`,
                    color: colorOf(100 - (ergo.monthUsd / alertUsd) * 100),
                  },
            ],
          },
        ])}

        {table(text.context, [text.used, text.tokens], 9, [
          {
            name: text.thisSession,
            cells: [
              {
                text: percent(cl?.contextPercent ?? null),
                color: colorOf(cl?.contextPercent == null ? null : 100 - cl.contextPercent),
              },
              { text: cl?.contextTokens == null ? '--' : text.compact(cl.contextTokens) },
            ],
          },
        ])}

        {ergo !== null && lineChart(ergo.dailyUsd)}
        {donutChart()}

        {hasFailure && (
          <Text dimColor>{text.failed}</Text>
        )}
        <Box marginTop={1}>
          <Button key="refresh" label={text.refresh} onPress={() => readAll($)} />
        </Box>
      </Box>
    )
  })
}
