// Reads one tool's usage and prints a small JSON. Calls no model.
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

const runJson = (file, args) => {
  const ran = spawnSync(file, args, {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 40_000,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  if (ran.status !== 0) throw new Error(`${file} failed`)
  return JSON.parse(ran.stdout)
}

const freeOf = window => {
  if (!window) return null
  const isReset = window.resets_at * 1000 <= Date.now()
  return isReset ? 100 : Math.max(0, 100 - window.used_percent)
}

const codex = () => {
  const root = join(homedir(), '.codex', 'sessions')
  const midnight = new Date().setHours(0, 0, 0, 0)
  const files = readdirSync(root, { recursive: true })
    .filter(name => name.endsWith('.jsonl'))
    .map(name => join(root, name))
    .map(path => ({ path, mtime: statSync(path).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)
  const out = { sessions: 0, total: 0, cached: 0 }
  let limits = null
  let readAt = ''

  for (const [index, file] of files.entries()) {
    const isToday = file.mtime >= midnight
    // Not used today: the newest files are enough to find the last quota.
    if (!isToday && (limits || index > 20)) break
    let before = { total_tokens: 0, cached_input_tokens: 0 }
    let hasToday = false

    for (const line of readFileSync(file.path, 'utf8').split('\n')) {
      if (!line.includes('"token_count"')) continue
      let row
      try {
        row = JSON.parse(line)
      } catch {
        continue // a line still being written
      }
      if (row.payload?.type !== 'token_count') continue
      const limit = row.payload.rate_limits
      if (limit?.limit_id === 'codex' && limit.primary && row.timestamp > readAt) {
        limits = limit
        readAt = row.timestamp
      }
      const total = row.payload.info?.total_token_usage
      if (!total) continue
      if (Date.parse(row.timestamp) >= midnight) {
        hasToday = true
        out.total += Math.max(0, total.total_tokens - before.total_tokens)
        out.cached += Math.max(0, total.cached_input_tokens - before.cached_input_tokens)
      }
      before = total
    }
    if (hasToday) out.sessions += 1
  }

  const windows = [limits?.primary, limits?.secondary]
  const byMinutes = minutes => freeOf(windows.find(w => w?.window_minutes === minutes))
  return {
    ...out,
    quota: { fiveHour: byMinutes(300), week: byMinutes(10080) },
    readAt: readAt || null,
  }
}

const agy = () => {
  const { groups } = runJson('agy', ['usage', '--json']).command.data
  const buckets = groups.flatMap(group => group.buckets)
  const free = id => {
    const fraction = buckets.find(b => b.id === id)?.remaining_fraction
    return typeof fraction === 'number' ? fraction * 100 : null
  }
  return {
    gemini: { fiveHour: free('gemini-5h'), week: free('gemini-weekly') },
    thirdParty: { fiveHour: free('3p-5h'), week: free('3p-weekly') },
  }
}

// Claude Code: every session's transcript holds each reply's usage; a reply
// spans several lines, so the last line of each message id counts.
const claude = () => {
  const root = join(homedir(), '.claude', 'projects')
  const midnight = new Date().setHours(0, 0, 0, 0)
  const replies = new Map()
  for (const name of readdirSync(root, { recursive: true })) {
    if (!String(name).endsWith('.jsonl')) continue
    const path = join(root, String(name))
    if (statSync(path).mtimeMs < midnight) continue
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      if (!line.includes('"usage"')) continue
      let row
      try {
        row = JSON.parse(line)
      } catch {
        continue
      }
      const usage = row.message?.usage
      if (row.type !== 'assistant' || !usage || Date.parse(row.timestamp) < midnight) continue
      replies.set(row.message.id ?? `${path}:${replies.size}`, usage)
    }
  }
  const out = { total: 0, cached: 0 }
  for (const u of replies.values()) {
    const read = u.cache_read_input_tokens ?? 0
    out.total += (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + read + (u.cache_creation_input_tokens ?? 0)
    out.cached += read
  }
  return out
}

const opencode = () => {
  // `--days N` counts today as day one, so the day of the month reaches the 1st.
  const modelsOf = days => runJson('opencode', ['stats', '--days', String(days), '--json']).models
  const isErgo = row => row.model.id.includes('ergo')
  const isDeepSeek = row => row.model.id.includes('deepseek')
  const sum = rows =>
    rows.reduce(
      (all, { tokens: t, cost }) => ({
        total: all.total + t.input + t.output + t.reasoning + t.cache.read + t.cache.write,
        cached: all.cached + t.cache.read,
        usd: all.usd + cost,
      }),
      { total: 0, cached: 0, usd: 0 },
    )
  const today = modelsOf(0)
  const now = new Date()
  const ergoSince = days => sum(modelsOf(days).filter(isErgo)).usd
  // A past day never changes: keep its spend and read only the missing ones.
  const closedFile = join(tmpdir(), 'painel-tasks-ergo-days.json')
  let closed = {}
  try {
    closed = JSON.parse(readFileSync(closedFile, 'utf8'))
  } catch {
    // first reading
  }
  const dailyUsd = []
  for (let day = 1; day < now.getDate(); day += 1) {
    const key = `${now.getFullYear()}-${now.getMonth() + 1}-${day}`
    if (closed[key] === undefined) {
      const back = now.getDate() - day + 1
      closed[key] = Math.max(0, ergoSince(back) - ergoSince(back - 1))
    }
    dailyUsd.push(closed[key])
  }
  writeFileSync(closedFile, JSON.stringify(closed))
  const ergoToday = sum(today.filter(isErgo))
  dailyUsd.push(ergoToday.usd)
  return {
    ergo: { ...ergoToday, monthUsd: dailyUsd.reduce((a, b) => a + b, 0), dailyUsd },
    deepseek: sum(today.filter(isDeepSeek)),
    others: sum(today.filter(row => !isErgo(row) && !isDeepSeek(row))),
  }
}

// Sessions share one reading: it is taken again only past the maximum age in
// seconds (0 always reads). The number in the name changes with the format.
const [tool, maxAge = '0'] = process.argv.slice(2)
const shared = join(tmpdir(), `painel-tasks-2-${tool}.json`)

const readShared = () => {
  try {
    const age = (Date.now() - statSync(shared).mtimeMs) / 1000
    if (age >= Number(maxAge)) return null
    const text = readFileSync(shared, 'utf8')
    JSON.parse(text)
    return text
  } catch {
    return null
  }
}

let text = readShared()
if (text === null) {
  text = JSON.stringify({ codex, agy, opencode, claude }[tool]())
  try {
    const draft = `${shared}.${process.pid}`
    writeFileSync(draft, text)
    renameSync(draft, shared)
  } catch {
    // Without the shared copy, each session reads for itself.
  }
}
process.stdout.write(text)
