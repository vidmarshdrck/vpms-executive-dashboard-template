import { useEffect, useMemo, useState } from 'react'
import { createVeClient } from './veData.js'
import { lusakaToday, loadDailyTodo, saveTodoTick, markTodo, todoProgress } from './dailyTodo.js'

const EMPTY_TEXT = 'Today\'s list hasn\'t arrived yet. It\'s added each morning before 07:00.'

export default function DailyTodoCard({ token = '', env = import.meta.env }) {
  const today = lusakaToday()
  const client = useMemo(() => createVeClient(env, token), [env, token])
  const [state, setState] = useState({ status: 'loading', items: [] })
  const [message, setMessage] = useState('')
  useEffect(() => {
    let cancelled = false
    loadDailyTodo(client, today).then((result) => { if (!cancelled) setState(result) })
    return () => { cancelled = true }
  }, [client, today])
  async function tick(item, done) {
    setMessage('')
    setState((current) => ({ ...current, items: markTodo(current.items, item.id, done) }))
    try {
      await saveTodoTick(client, item.id, done)
    } catch (error) {
      setState((current) => ({ ...current, items: markTodo(current.items, item.id, !done) }))
      setMessage(error.message)
    }
  }
  const progress = todoProgress(state.items)
  return (
    <section className="card" aria-label="Today's to-do" style={{ marginBottom: 16 }}>
      <div className="card-head"><h2>Today's to-do</h2><span className="chip na">{state.status === 'ok' ? progress.label : today}</span></div>
      <div className="card-body">
        {message && <p className="vh-status" role="status">{message}</p>}
        {state.status === 'loading' && <p className="vh-muted">Loading today's list…</p>}
        {state.status === 'signed-out' && <p className="vh-muted">Sign in again to see today's to-do.</p>}
        {state.status === 'error' && <p className="vh-muted">{state.message}</p>}
        {state.status === 'ok' && !state.items.length && <p className="vh-muted">{EMPTY_TEXT}</p>}
        {state.status === 'ok' && state.items.length > 0 && (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {state.items.map((item) => (
              <li key={item.id}>
                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', margin: 0 }}>
                  <input type="checkbox" checked={item.done} onChange={(event) => tick(item, event.target.checked)} style={{ marginTop: 3 }} />
                  <span style={item.done ? { textDecoration: 'line-through', opacity: 0.6 } : undefined}>{item.title}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
