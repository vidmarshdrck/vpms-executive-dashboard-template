import test from 'node:test'
import assert from 'node:assert/strict'
import { lusakaToday, normaliseTodos, todoProgress, markTodo, loadDailyTodo, saveTodoTick, DAILY_TODO_TABLE } from './dailyTodo.js'

function fakeClient({ rows = [], error = null, updated = null } = {}) {
  const calls = []
  const chain = {
    select(columns) { calls.push(['select', columns]); return chain },
    eq(column, value) { calls.push(['eq', column, value]); return chain },
    order(column, options) { calls.push(['order', column, options]); return Promise.resolve({ data: rows, error }) },
    update(values) { calls.push(['update', values]); return chain },
    single() { return Promise.resolve({ data: updated, error }) },
  }
  return { calls, from(table) { calls.push(['from', table]); return chain } }
}

test('today follows Lusaka time, not UTC', () => {
  assert.equal(lusakaToday(new Date('2026-12-15T22:30:00Z')), '2026-12-16')
  assert.equal(lusakaToday(new Date('2026-12-15T21:59:00Z')), '2026-12-15')
})

test('rows are cleaned and kept in list order', () => {
  const items = normaliseTodos([
    { id: 'b', position: 2, title: ' Reply about Martha ', done: false },
    { id: 'x', position: 3, title: '   ' },
    { id: 'a', position: 1, title: 'Answer Gain Context', done: true, done_at: '2026-12-15T07:00:00Z' },
    null,
  ])
  assert.deepEqual(items.map((item) => item.id), ['a', 'b'])
  assert.equal(items[1].title, 'Reply about Martha')
  assert.deepEqual(todoProgress(items), { done: 1, total: 2, label: '1 of 2 done' })
  assert.equal(todoProgress([]).label, 'Nothing listed yet')
  assert.equal(markTodo(items, 'b', true)[1].done, true)
  assert.equal(markTodo(items, 'a', false)[0].doneAt, '')
})

test('loading reads only the given day from the daily to-do table', async () => {
  const client = fakeClient({ rows: [{ id: '1', position: 1, title: 'Run the VPMS release', done: false }] })
  const result = await loadDailyTodo(client, '2026-12-15')
  assert.equal(result.status, 'ok')
  assert.equal(result.items.length, 1)
  assert.deepEqual(client.calls[0], ['from', DAILY_TODO_TABLE])
  assert.ok(client.calls.some((call) => call[0] === 'eq' && call[1] === 'todo_date' && call[2] === '2026-12-15'))
})

test('loading without a session or with an error says so instead of failing', async () => {
  assert.equal((await loadDailyTodo(null, '2026-12-15')).status, 'signed-out')
  const failed = await loadDailyTodo(fakeClient({ error: { message: 'permission denied' } }), '2026-12-15')
  assert.equal(failed.status, 'error')
  assert.deepEqual(failed.items, [])
})

test('a tick sends only the done flag and reports a refused save', async () => {
  const client = fakeClient({ updated: { id: '1', done: true } })
  assert.equal(await saveTodoTick(client, '1', true), true)
  assert.deepEqual(client.calls.find((call) => call[0] === 'update'), ['update', { done: true }])
  await assert.rejects(() => saveTodoTick(fakeClient({ error: { message: 'denied' } }), '1', true), /not saved/)
  await assert.rejects(() => saveTodoTick(null, '1', true), /Sign in/)
})
