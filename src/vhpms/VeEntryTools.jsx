import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { compareBudgets, loadVeEntries, mediaPreviewUrl, saveVeEntry, transferUsd } from './veEntries.js'

const FIELD_SETS = {
  customer: [['name','Name','text'],['phone','Phone','tel'],['products','Products','text'],['status','Status','text'],['due_date','Due date','date']],
  family: [['owner','Account owner','text'],['product','Product or plan','text'],['due_date','Due date','date'],['slots_total','Slots','number']],
  fund: [['direction','Flow','select', ['income','expense','transfer']],['amount','Amount','number'],['occurred_at','Transaction time','datetime-local'],['account_id','Fund account / transfer from','text'],['to_account_id','Transfer to account','text'],['family_id','Family account ID','text'],['slot','Slot','number'],['category','Budget category','select',['Uncategorized','Product payments','Airtime','Agent commissions','Content creation','Content boosting','Other']],['description','Details','text'],['from_currency','From currency','select',['ZMW','USD']],['to_currency','To currency','select',['ZMW','USD']],['fx_rate','FCB USD sell rate (ZMW per USD)','number'],['rate_quoted_at','FCB quote time','datetime-local']],
  account: [['label','Account name','text'],['bank','Provider','select',['Airtel','MTN','FNB','First Capital Bank']],['currency','Currency','select',['ZMW','USD']],['account_last4','Last four digits','text'],['opening_balance','Opening balance','number']],
  budget: [['category','Category','select',['Product payments','Airtime','Agent commissions','Content creation','Content boosting','Other']],['product','Product','text'],['planned_amount','Budget amount','number'],['scheduled_on','Scheduled date','date'],['recurrence','Recurrence','select',['Once','Weekly','Monthly']]],
  post: [['channel','Channel','text'],['scheduled_at','Scheduled time','datetime-local'],['format','Format','select',['Story','Reel','Post']],['caption','Caption','textarea']],
}

const TITLES = { customer: 'Customer', family: 'Family account', fund: 'Fund transaction', account: 'Fund account', budget: 'Budget', post: 'Scheduled post' }

export function useVeEntries(token) {
  const [loaded, setLoaded] = useState({ token: '', entries: [], error: '' })
  useEffect(() => {
    if (!token) return undefined
    let alive = true
    loadVeEntries(token).then((result) => { if (alive) setLoaded({ token, ...result }) }).catch((cause) => { if (alive) setLoaded({ token, entries: [], error: cause.message }) })
    return () => { alive = false }
  }, [token])
  async function add(kind, payload, file) {
    const next = await saveVeEntry(token, kind, payload, file)
    setLoaded((old) => ({ token, error: '', entries: [next, ...(old.token === token ? old.entries : [])] }))
    return next
  }
  return { entries: loaded.token === token ? loaded.entries : [], error: loaded.token === token ? loaded.error : '', add }
}

function Field({ field }) {
  const [name, label, type, options] = field
  return <label className="ve-entry-field"><span>{label}</span>{type === 'select'
    ? <select name={name} defaultValue={options[0]}>{options.map((item) => <option key={item} value={item}>{item}</option>)}</select>
    : type === 'textarea' ? <textarea name={name} rows="3" />
      : <input name={name} type={type} min={type === 'number' ? '0' : undefined} step={type === 'number' ? 'any' : undefined} />}</label>
}

function AddEntry({ kind, onSave, onClose, accounts = [], families = [] }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form).entries())
    const file = values.media instanceof File && values.media.size ? values.media : null
    delete values.media
    for (const key of Object.keys(values)) if (typeof values[key] === 'string') values[key] = values[key].trim()
    if (kind === 'fund') {
      const from = accounts.find((account) => String(account.id) === values.account_id)
      const to = accounts.find((account) => String(account.id) === values.to_account_id)
      if (from && from.currency !== values.from_currency) { setProblem(`The source account is ${from.currency}. Choose that currency.`); return }
      if (values.direction === 'transfer' && !to) { setProblem('Choose a destination account for the transfer.'); return }
      if (to && to.currency !== values.to_currency) { setProblem(`The destination account is ${to.currency}. Choose that currency.`); return }
      if (values.direction === 'transfer' && values.account_id === values.to_account_id) { setProblem('Choose two different accounts.'); return }
    }
    if (kind === 'fund' && values.direction === 'transfer' && values.from_currency === 'ZMW' && values.to_currency === 'USD') {
      values.converted_usd = transferUsd(values.amount, values.fx_rate)
      values.fx_source = 'First Capital Bank Zambia · USD sell'
    }
    setBusy(true); setProblem('')
    try { await onSave(kind, values, file); onClose() } catch (error) { setProblem(error.message) } finally { setBusy(false) }
  }
  useEffect(() => {
    function onKey(event) { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const dialog = <div className="ve-entry-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section role="dialog" aria-modal="true" aria-label={`Add ${TITLES[kind]}`} className="ve-entry-dialog">
      <div className="ve-entry-heading"><h2>Add {TITLES[kind]}</h2><button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Close form">Close</button></div>
      <form onSubmit={submit} className="ve-entry-form">
        {FIELD_SETS[kind].map((field) => ['account_id', 'to_account_id'].includes(field[0]) && accounts.length
          ? <label key={field[0]} className="ve-entry-field"><span>{field[1]}</span><select name={field[0]} required={field[0] === 'account_id'}><option value="">{field[0] === 'account_id' ? 'Choose account' : 'No destination account'}</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currency}</option>)}</select></label>
          : field[0] === 'family_id' && families.length
            ? <label key={field[0]} className="ve-entry-field"><span>Family account</span><select name="family_id"><option value="">General / no family account</option>{families.map((family) => <option key={family.id} value={family.id}>{family.owner} · {family.plan || family.product || family.id}</option>)}</select></label>
            : <Field key={field[0]} field={field} />)}
        {kind === 'post' && <label className="ve-entry-field"><span>Photo or video</span><input type="file" name="media" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" /></label>}
        {kind === 'fund' && <p className="stat-desc">For a ZMW to USD transfer, enter the First Capital Bank USD selling rate quoted when the transfer occurred. The rate and quote time are saved with the transaction.</p>}
        {problem && <p role="alert" className="ve-entry-error">{problem}</p>}
        <div className="ve-entry-actions"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : `Save ${TITLES[kind]}`}</button></div>
      </form>
    </section>
  </div>
  return createPortal(dialog, document.body)
}

function MediaLink({ token, path }) {
  const [url, setUrl] = useState('')
  useEffect(() => { let alive = true; mediaPreviewUrl(token, path).then((next) => { if (alive) setUrl(next) }); return () => { alive = false } }, [token, path])
  return url ? <a href={url} target="_blank" rel="noreferrer">View media</a> : <span>Media unavailable</span>
}

function labelFor(entry) {
  const p = entry.payload || {}
  if (entry.kind === 'customer') return p.name
  if (entry.kind === 'family') return `${p.owner} · ${p.product}`
  if (entry.kind === 'account') return `${p.label} · ${p.currency}`
  if (entry.kind === 'budget') return `${p.category} · ${p.product || 'General'} · ${p.planned_amount}`
  if (entry.kind === 'post') return `${p.format} · ${p.channel} · ${p.scheduled_at}`
  return `${p.direction} · ${p.amount} · ${p.description || p.occurred_at}`
}

export function VeEntryPanel({ kind, token, entries, error, onSave, expenses = [], accounts = [], families = [] }) {
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState('')
  if (!token) return null
  const mine = entries.filter((entry) => entry.kind === kind)
  const categories = [...new Set(mine.map((entry) => entry.payload?.category).filter(Boolean))]
  const recordedExpenses = entries.filter((entry) => entry.kind === 'fund' && entry.payload.direction === 'expense' && entry.payload.from_currency !== 'USD').map((entry) => ({ date: String(entry.payload.occurred_at).slice(0, 10), category: entry.payload.category, amount: Number(entry.payload.amount) || 0 }))
  const comparisons = kind === 'budget' ? compareBudgets(mine, [...expenses, ...recordedExpenses], category) : []
  return <section className="card ve-entry-panel">
    <div className="card-head ve-entry-heading"><h2>{kind === 'post' ? 'Planned posts' : `Added ${TITLES[kind].toLowerCase()}s`}</h2><button type="button" className="btn btn-primary" onClick={() => setOpen(true)} disabled={Boolean(error)}>Add {TITLES[kind]}</button></div>
    <div className="card-body">
      {error ? <p role="status" className="ve-entry-error">{error}</p> : null}
      {kind === 'budget' && <label className="ve-filter">Category <select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>}
      {kind === 'budget' && comparisons.length ? <div className="ve-budget-compare" role="img" aria-label="Budget compared with recorded expenses">{comparisons.map((item) => { const maximum = Math.max(item.planned, item.actual, 1); return <div key={item.id} className="ve-budget-row"><strong>{item.payload.category} · {item.payload.product || 'General'}</strong><span>Budget {item.planned.toLocaleString()} · Actual {item.actual.toLocaleString()}</span><div className="ve-budget-bars"><i style={{ width: `${item.planned / maximum * 100}%` }} /><b style={{ width: `${item.actual / maximum * 100}%` }} /></div></div> })}</div> : null}
      {mine.length ? <ul className="ve-entry-list">{mine.filter((entry) => !category || entry.payload?.category === category).map((entry) => <li key={entry.id}><strong>{labelFor(entry)}</strong>{entry.kind === 'post' && entry.media_path ? <MediaLink token={token} path={entry.media_path} /> : null}</li>)}</ul> : <p className="empty">No {kind === 'post' ? 'posts' : `${kind} records`} added here yet.</p>}
    </div>
    {open && <AddEntry kind={kind} onSave={onSave} onClose={() => setOpen(false)} accounts={accounts} families={families} />}
  </section>
}
