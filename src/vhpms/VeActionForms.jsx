import { useEffect, useState } from 'react'
import { addBudget, addCustomer, addFamilyAccount, addFundTransaction, addPlannedPost, loadBudgets, signedPostMediaUrl } from './veOperations.js'
import VeDialog from './VeDialog.jsx'

function ActionForm({ title, description, open, onClose, onSave, children }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    const values = Object.fromEntries(data.entries())
    if (data.has('products')) values.products = data.getAll('products')
    const file = values.media instanceof File && values.media.size ? values.media : null
    delete values.media
    setBusy(true); setError('')
    try { await onSave(values, file); onClose() } catch (cause) { setError(cause.message) } finally { setBusy(false) }
  }
  return <VeDialog title={`New ${title.toLowerCase()}`} description={description || `Enter the details below to add a ${title.toLowerCase()}.`} open={open} onClose={onClose}><form className="ve-action-form" onSubmit={submit}>{children}<div className="ve-action-submit"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div></form>{error && <p className="ve-form-error" role="alert">{error}</p>}</VeDialog>
}

export function AddCustomer({ token, model, onCreated, open, onClose, previewActions }) {
  if (!token) return null
  return <ActionForm title="Customer" open={open} onClose={onClose} onSave={async (values) => { if (previewActions) await previewActions.customer(values); else await addCustomer(token, values); await onCreated() }}>
    <label>Name<input name="name" required /></label><label>Nickname<input name="nickname" /></label><label>Phone<input name="phone" type="tel" /></label>
    <fieldset className="ve-product-choices ve-action-wide"><legend>Products · select one or more</legend>{model.products.filter((item) => item.active).map((item) => <label key={item.id}><input type="checkbox" name="products" value={item.name} />{item.name}</label>)}</fieldset>
    <label>Status<select name="status"><option>CONNECTED</option><option>DISCONNECTED</option></select></label>
    <label>Due date<input name="due_date" type="date" defaultValue={model.today} /></label>
  </ActionForm>
}

export function AddFamilyAccount({ token, model, onCreated, open, onClose, previewActions }) {
  if (!token) return null
  return <ActionForm title="Family account" open={open} onClose={onClose} onSave={async (values) => { if (previewActions) await previewActions.family(values); else await addFamilyAccount(token, values); await onCreated() }}>
    <label>Existing account owner<select name="aaid"><option value="">Create a new owner</option>{(model.accountAgents || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <label>New owner name<input name="owner_name" placeholder="Enter name if new" /></label>
    <label>Product<select name="product" required><option value="">Choose product</option>{model.products.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}</select></label>
    <label>Owner email<input name="email" type="email" /></label>
    <label>Owner phone<input name="owner_phone" type="tel" /></label>
    <label>Due date<input name="due_date" type="date" defaultValue={model.today} /></label>
    <label>Slots<input name="slots_total" type="number" min="1" max="5" step="1" defaultValue="5" required /></label>
  </ActionForm>
}

export function AddFundTransaction({ token, model, onCreated, open, onClose, previewActions }) {
  const [direction, setDirection] = useState('income')
  const [fromId, setFromId] = useState('')
  const [toId, setToId] = useState('')
  if (!token) return null
  const from = model.bankAccounts.find((account) => account.id === fromId)
  const to = model.bankAccounts.find((account) => account.id === toId)
  const needsQuote = direction === 'transfer' && from?.currency === 'ZMW' && to?.currency === 'USD'
  const categories = [...new Set(['other', ...model.bankTransactions.map((row) => row.category), ...model.expenses.map((row) => row.category)].filter(Boolean))]
  return <ActionForm title="Fund transaction" open={open} onClose={onClose} onSave={async (values) => { if (previewActions) await previewActions.fund(values, model.bankAccounts); else await addFundTransaction(token, values, model.bankAccounts); await onCreated() }}>
    <label>Flow<select name="direction" value={direction} onChange={(event) => setDirection(event.target.value)}><option value="income">Income</option><option value="expense">Expense</option><option value="transfer">Transfer</option></select></label>
    <label>Fund account<select name="account_id" value={fromId} onChange={(event) => setFromId(event.target.value)} required><option value="">Choose account</option>{model.bankAccounts.map((account) => <option key={account.id} value={account.id}>{account.label} · {account.currency}</option>)}</select></label>
    {direction === 'transfer' && <label>Transfer to<select name="to_account_id" value={toId} onChange={(event) => setToId(event.target.value)} required><option value="">Choose destination</option>{model.bankAccounts.map((account) => <option key={account.id} value={account.id}>{account.label} · {account.currency}</option>)}</select></label>}
    <label>Amount {from?.currency || ''}<input name="amount" type="number" min="0.01" step="0.01" required /></label>
    <label>Transaction time<input name="occurred_at" type="datetime-local" required /></label>
    <label>Description<input name="description" required /></label>
    {direction !== 'transfer' && <label>Category<select name="category">{categories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>}
    <label>Family account<select name="family_account_id"><option value="">General · no family account</option>{model.accounts.map((account) => <option key={account.id} value={account.id}>{account.owner} · {account.plan} · {account.id}</option>)}</select></label>
    <label>Slot<input name="slot_no" type="number" min="1" max="5" step="1" placeholder="If linked" /></label>
    <p className="ve-action-note">This records a bank ledger movement. Customer orders and supplier expenses remain in their existing VE records.</p>
    {needsQuote && <><label>FCB USD sell rate · ZMW per USD<input name="fx_rate" type="number" min="0.0001" step="0.0001" required /></label><label>FCB quote time<input name="fx_quoted_at" type="datetime-local" required /></label><label>FCB quote or receipt reference<input name="fx_evidence" required placeholder="Reference on your bank record" /></label><p className="ve-action-note">Enter the First Capital Bank selling quote recorded at the transfer time. The rate, quote time, reference, and converted USD amount will be saved with both ledger entries.</p></>}
  </ActionForm>
}

export function CategoryBudgets({ token, model, onCreated, open, onClose, previewActions }) {
  const [storedRows, setRows] = useState(model.budgets || [])
  const rows = model.preview ? model.budgets || [] : storedRows
  const [error, setError] = useState('')
  const [category, setCategory] = useState('')
  useEffect(() => {
    if (!token || model.preview) return undefined
    let active = true
    loadBudgets(token).then((items) => { if (active) { setRows(items); setError('') } }).catch((cause) => { if (active) setError(cause.message) })
    return () => { active = false }
  }, [token, model.preview])
  const categories = [...new Set([...rows.map((row) => row.category), ...model.bankTransactions.map((row) => row.category), ...model.expenses.map((row) => row.category)].filter(Boolean))]
  const month = model.today.slice(0, 7)
  const visible = rows.filter((row) => String(row.month).slice(0, 7) === month && (!category || row.category === category))
  const bankCurrency = new Map(model.bankAccounts.map((account) => [account.id, account.currency]))
  async function save(values) {
    if (previewActions) await previewActions.budget(values)
    else { await addBudget(token, values); setRows(await loadBudgets(token)) }
    await onCreated()
  }
  return <>{token && <ActionForm title="Monthly budget" open={open} onClose={onClose} onSave={save}>
    <label>Month<input name="month" type="month" defaultValue={month} required /></label>
    <label>Category<input name="category" list="ve-budget-categories" required placeholder="e.g. bank charges" /><datalist id="ve-budget-categories">{categories.map((item) => <option key={item} value={item} />)}</datalist></label>
    <label>Spending source<select name="actual_source"><option value="expenses">Expenses</option><option value="bank">Bank ledger · ZMW</option></select></label>
    <label>Budget amount · ZMW<input name="planned_zmw" type="number" min="0.01" step="0.01" required /></label>
  </ActionForm>}<section className="card ve-category-budgets"><div className="card-head"><h2>Monthly category budgets · {month}</h2></div><div className="card-body">
    <label className="ve-filter">Category <select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
    {error && <p className="ve-form-error" role="status">{error}</p>}
    {visible.length ? <div className="ve-budget-rows">{visible.map((row) => {
      const planned = Number(row.planned_zmw) || 0
      const actual = row.actual_source === 'bank'
        ? model.bankTransactions.filter((txn) => txn.category === row.category && txn.date.startsWith(month) && txn.amount < 0 && bankCurrency.get(txn.accountId) === 'ZMW').reduce((sum, txn) => sum - txn.amount, 0)
        : model.expenses.filter((expense) => expense.category === row.category && expense.date.startsWith(month)).reduce((sum, expense) => sum + expense.amount, 0)
      const max = Math.max(planned, actual, 1)
      return <div key={row.id} className="ve-budget-row"><strong>{row.category}</strong><span className="stat-desc">Budget K {planned.toLocaleString()} · Spent K {actual.toLocaleString()} · {row.actual_source === 'bank' ? 'Bank ledger' : 'Expenses'}</span><div className="ve-budget-bars"><span style={{ width: `${planned / max * 100}%` }} aria-label="Budget" /><span style={{ width: `${actual / max * 100}%` }} aria-label="Spent" /></div></div>
    })}</div> : <p className="empty">No category budgets recorded for this month.</p>}
  </div></section></>
}

function MediaLink({ token, path }) {
  const [url, setUrl] = useState('')
  const direct = String(path || '').startsWith('blob:') ? path : ''
  useEffect(() => { if (direct) return undefined; let active = true; signedPostMediaUrl(token, path).then((next) => { if (active) setUrl(next) }).catch(() => {}); return () => { active = false } }, [token, path, direct])
  return direct || url ? <a href={direct || url} target="_blank" rel="noreferrer">View photo or video</a> : null
}

export function PlannedPosts({ token, model, onCreated, open, onClose, previewActions }) {
  const [format, setFormat] = useState('Story')
  return <>{token && <ActionForm title="Planned post" open={open} onClose={onClose} onSave={async (values, file) => { if (previewActions) await previewActions.post(values, file); else await addPlannedPost(token, values, file); await onCreated() }}>
      <label>Channel<input name="channel" required placeholder="e.g. Instagram" /></label>
      <label>Campaign<input name="campaign" required /></label>
      <label>Format<select name="post_format" value={format} onChange={(event) => setFormat(event.target.value)}><option>Story</option><option>Reel</option><option>Post</option></select></label>
      <label>Scheduled time<input name="scheduled_at" type="datetime-local" required /></label>
      <label className="ve-action-wide">Caption<textarea name="caption" rows="3" /></label>
      <label className="ve-action-wide">Photo or video<input name="media" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" required={format !== 'Post'} /></label>
      <p className="ve-action-note">This schedules the item in VE. It does not publish to the social network.</p>
    </ActionForm>}<section className="card ve-planned-posts"><div className="card-head"><h2>Planned stories and reels</h2></div><div className="card-body">{model.posts.filter((post) => post.status === 'Scheduled').length ? <ul className="ve-entry-list">{model.posts.filter((post) => post.status === 'Scheduled').map((post) => <li key={post.id}><strong>{post.post}</strong><span>{post.format || 'Post'} · {post.channel} · {post.scheduledAt || post.date}</span>{token && post.mediaPath && <MediaLink token={token} path={post.mediaPath} />}</li>)}</ul> : <p className="empty">No planned posts recorded.</p>}</div></section></>
}
