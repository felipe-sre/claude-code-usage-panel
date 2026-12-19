export type TaskStatus = 'pending' | 'in_progress' | 'completed'
export type Task = { id: string; text: string; status: TaskStatus }
/** Percentage left in each window; null when there is no reading. */
export type Quota = { fiveHour: number | null; week: number | null }
export type ClaudeUsage = {
  contextPercent: number | null
  contextTokens: number | null
  quota: Quota
  usd: number | null
}
export type CodexUsage = {
  quota: Quota
  readAt: string | null
  sessions: number
  total: number
  cached: number
}
export type AgyUsage = { gemini: Quota; thirdParty: Quota }
export type Tokens = { total: number; cached: number; usd: number }
/** `ergo`, `deepseek` and `others` do not overlap; `dailyUsd` runs from the 1st to today. */
export type OpenCodeUsage = {
  ergo: Tokens & { monthUsd: number; dailyUsd: number[] }
  deepseek: Tokens
  others: Tokens
}
/** Claude Code tokens today, all sessions on this computer. */
export type ClaudeDay = { total: number; cached: number }
export type Source<T> = { data: T | null; isFailed: boolean }

declare module 'claude-code' {
  interface PluginState {
    'painel-tasks': {
      tasks: Shaped<Task[]>
      claude: Shaped<ClaudeUsage | null>
      codex: Shaped<Source<CodexUsage>>
      agy: Shaped<Source<AgyUsage>>
      opencode: Shaped<Source<OpenCodeUsage>>
      claudeDay: Shaped<Source<ClaudeDay>>
    }
  }
}
