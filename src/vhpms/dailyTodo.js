// Today's checklist from the Daily todo page, read from Supabase for the Activities dashboard.
// The morning refresh writes the rows; VPMS only reads them and saves ticks.

export const DAILY_TODO_TABLE = 'vhpms_daily_todo'
export const DAILY_TODO_COLUMNS = 'id,todo_date,position,title,done,done_at'
export const DAILY_TODO_ZONE = 'Africa/Lusaka'

export function lusakaToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: DAILY_TODO_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const pick = (type) => parts.find((part) => part.type === type)?.value
  return `${pick('year')}-${pick('month')}-${pick('day')}`
}

export function normaliseTodos(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => row && row.id && String(row.title || '').trim())
    .map((row) => ({ id: String(row.id), position: Number(row.position) || 0, title: String(row.title).trim(), done: row.done === true, doneAt: row.done_at || '' }))
    .sort((a, b) => a.position - b.position)
}

export function todoProgress(items) {
  const done = items.filter((item) => item.done).length
  return { done, total: items.length, label: items.length ? `${done} of ${items.length} done` : 'Nothing listed yet' }
}

export function markTodo(items, id, done) {
  return items.map((item) => item.id === id ? { ...item, done, doneAt: done ? new Date().toISOString() : '' } : item)
}

export async function loadDailyTodo(client, date = lusakaToday()) {
  if (!client) return { status: 'signed-out', items: [] }
  try {
    const result = await client.from(DAILY_TODO_TABLE).select(DAILY_TODO_COLUMNS).eq('todo_date', date).order('position', { ascending: true })
    if (result.error) return { status: 'error', items: [], message: 'Today\'s to-do could not be loaded.' }
    return { status: 'ok', items: normaliseTodos(result.data) }
  } catch {
    return { status: 'error', items: [], message: 'Today\'s to-do could not be loaded.' }
  }
}

export async function saveTodoTick(client, id, done) {
  if (!client) throw new Error('Sign in again to tick items.')
  const result = await client.from(DAILY_TODO_TABLE).update({ done: done === true }).eq('id', id).select('id,done').single()
  if (result.error || !result.data) throw new Error('The tick was not saved. Try again.')
  return result.data.done === true
}
