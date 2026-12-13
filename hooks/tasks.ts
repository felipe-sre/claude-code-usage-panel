import type { Task, TaskStatus } from '../types'

const PLAN_TOOL = 'mcp__ccd_turn__update_plan'

type Fields = Record<string, unknown>

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null

const statusOf = (value: unknown): TaskStatus =>
  value === 'in_progress' || value === 'completed' ? value : 'pending'

const listOf = (value: unknown): Task[] | null =>
  Array.isArray(value)
    ? value.filter(isFields).map((item, index) => ({
        id: String(index + 1),
        text: String(item.content ?? ''),
        status: statusOf(item.status),
      }))
    : null

const planStep = (tasks: Task[], input: Fields): Task[] => {
  let next = listOf(input.items) ?? tasks

  if (Array.isArray(input.done)) {
    const done = input.done.map(String)
    next = next.map(t => (done.includes(t.id) ? { ...t, status: 'completed' } : t))
  }

  if (input.advance === true) {
    next = completeCurrent(next)
    const upcoming = next.find(t => t.status === 'pending')?.id
    next = next.map(t => (t.id === upcoming ? { ...t, status: 'in_progress' } : t))
  }

  if (input.start !== undefined) {
    next = next.map(t =>
      t.id === String(input.start) ? { ...t, status: 'in_progress' } : t,
    )
  }

  return next
}

/** Completes the step in progress. */
export const completeCurrent = (tasks: Task[]): Task[] =>
  tasks.map(t => (t.status === 'in_progress' ? { ...t, status: 'completed' } : t))

/** The list after a tool call that succeeded. */
export const applyTool = (
  tasks: Task[],
  tool: string,
  input: Fields,
  result: unknown,
): Task[] => {
  if (tool === PLAN_TOOL) {
    return planStep(tasks, input)
  }

  if (tool === 'TodoWrite') {
    return listOf(input.todos) ?? tasks
  }

  if (tool === 'TaskCreate') {
    const made = isFields(result) && isFields(result.task) ? result.task : null

    return made === null
      ? tasks
      : [
          ...tasks.filter(t => t.id !== String(made.id)),
          { id: String(made.id), text: String(made.subject), status: 'pending' },
        ]
  }

  if (tool === 'TaskUpdate') {
    const id = String(input.taskId)

    if (input.status === 'deleted') {
      return tasks.filter(t => t.id !== id)
    }

    return tasks.map(t =>
      t.id === id
        ? {
            ...t,
            text: typeof input.subject === 'string' ? input.subject : t.text,
            status: input.status === undefined ? t.status : statusOf(input.status),
          }
        : t,
    )
  }

  return tasks
}

export const isTaskTool = (tool: string): boolean =>
  [PLAN_TOOL, 'TodoWrite', 'TaskCreate', 'TaskUpdate'].includes(tool)
