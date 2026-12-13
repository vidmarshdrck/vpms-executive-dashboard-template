import { useCallback, useEffect, useState } from 'react'
import BusinessWorkspace from './BusinessWorkspace.jsx'
import VaiDialog from './VaiDialog.jsx'
import { OWNER_USERNAME } from './directory.js'
import { useReportingPeriod } from './TimeframePopover.jsx'
import { todayIso } from './veData.js'
import { DEAL_STATUSES, DELIVERY_STATUSES, VPMS_TIERS, dealInPeriod, depositDue, displayDealDate, displayDealMoney, proposedPricing, quickView, totalsByCurrency } from './vaiDeals.js'
import { loadVaiDeals, saveVaiDeal, saveVaiPricing } from './vaiDealsClient.js'
import './vaiDeals.css'

const EMPTY = { deals: { access: 'blocked', rows: [], message: 'Sign in to view deals.' }, pricing: { access: 'blocked', rows: [], message: 'Sign in to view pricing.' }, links: [], canWrite: false }
const FIELDS = [
  ['client_name', 'Client'], ['deal_status', 'Deal status'], ['closed_amount', 'Closed amount'], ['currency', 'Currency'],
  ['delivery_status', 'Delivery status'], ['close_date', 'Close date'], ['delivered_on', 'Delivered on'], ['vpms_tier', 'VPMS tier'],
  ['quoted_amount', 'Quoted amount'], ['deposit_received', 'Deposit received'], ['target_go_live', 'Target go-live'],
  ['next_step', 'Next step'], ['prospect_id', 'Prospect ID'], ['id', 'Deal ID'], ['country', 'Country'], ['notes', 'Notes'],
  ['build_milestone', 'Build milestone'], ['testing_milestone', 'Testing milestone'], ['signoff_milestone', 'Sign-off milestone'],
  ['rollout_milestone', 'Rollout milestone'], ['headcount', 'Headcount'], ['active_customers', 'Active customers'], ['integrations', 'Integrations'],
]
const DATE_FIELDS = new Set(['close_date', 'delivered_on', 'target_go_live', 'build_milestone', 'testing_milestone', 'signoff_milestone', 'rollout_milestone'])
const MONEY_FIELDS = new Set(['closed_amount', 'quoted_amount', 'deposit_received'])
const NUMBER_FIELDS = new Set(['headcount', 'active_customers'])

function StatusPill({ value }) {
  const tone = value === 'Closed won' || value === 'Delivered' ? 'green' : value === 'Closed lost' || value === 'On hold' ? 'amber' : 'na'
  return <span className={`chip ${tone} vai-status`}>{value}</span>
}

function dealDisplay(deal, key) {
  const value = deal[key]
  if (DATE_FIELDS.has(key)) return displayDealDate(value)
  if (MONEY_FIELDS.has(key)) return displayDealMoney(value, deal.currency)
  if (key === 'id') return value || 'Assigned when saved'
  return value == null || value === '' ? '—' : String(value)
}

function DealForm({ initial, links, onSave, onCancel, busy, error }) {
  const [draft, setDraft] = useState(() => ({ deal_status: 'Prospecting', delivery_status: 'Not started', ...initial }))
  const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }))
  const list = links.filter((link) => link.kind === 'client' || link.kind === 'prospect')
  const linked = draft.client_id ? `client:${draft.client_id}` : draft.prospect_id ? `prospect:${draft.prospect_id}` : ''
  function link(value) {
    const selected = list.find((item) => `${item.kind}:${item.id}` === value)
    setDraft((current) => ({ ...current, client_id: selected?.kind === 'client' ? selected.id : '', prospect_id: selected?.kind === 'prospect' ? selected.id : '', client_name: selected ? selected.name : current.client_name }))
  }
  const input = (key, label, type = 'text', extra = {}) => <label key={key}>{label}<input type={type} value={draft[key] ?? ''} onChange={(event) => set(key, event.target.value)} {...extra} /></label>
  return <form className="vai-form" onSubmit={(event) => { event.preventDefault(); onSave(draft) }}>
    <label>Existing VAI link<select value={linked} onChange={(event) => link(event.target.value)}><option value="">No linked record</option>{list.map((item) => <option key={`${item.kind}:${item.id}`} value={`${item.kind}:${item.id}`}>{item.kind === 'client' ? 'Client' : 'Prospect'} · {item.name}</option>)}</select></label>
    {input('client_name', 'Client or prospect name', 'text', { required: true })}
    <label>Deal status<select value={draft.deal_status} onChange={(event) => set('deal_status', event.target.value)}>{DEAL_STATUSES.map((value) => <option key={value}>{value}</option>)}</select></label>
    <label>Delivery status<select value={draft.delivery_status} onChange={(event) => set('delivery_status', event.target.value)}>{DELIVERY_STATUSES.map((value) => <option key={value}>{value}</option>)}</select></label>
    <label>VPMS tier<select value={draft.vpms_tier || ''} onChange={(event) => set('vpms_tier', event.target.value)}><option value="">Not agreed</option>{VPMS_TIERS.map((value) => <option key={value}>{value}</option>)}</select></label>
    {input('currency', 'Agreed billing currency · ISO code', 'text', { maxLength: 3, placeholder: 'ZMW' })}
    {input('quoted_amount', 'Quoted amount', 'number', { min: 0, step: '0.01' })}
    {input('closed_amount', 'Final closed amount', 'number', { min: 0, step: '0.01' })}
    {input('deposit_received', 'Deposit actually received', 'number', { min: 0, step: '0.01' })}
    {input('close_date', 'Close date', 'date')}
    {input('delivered_on', 'Actually delivered on', 'date')}
    {input('target_go_live', 'Target go-live', 'date')}
    {input('next_step', 'Next step')}
    {input('country', 'Country')}
    <label>Notes<textarea value={draft.notes || ''} onChange={(event) => set('notes', event.target.value)} rows="3" /></label>
    <fieldset><legend>Optional delivery milestones</legend><div className="vai-form-grid">{[['build_milestone', 'Build'], ['testing_milestone', 'Testing'], ['signoff_milestone', 'Sign-off'], ['rollout_milestone', 'Rollout']].map(([key, label]) => input(key, label, 'date'))}</div></fieldset>
    <fieldset><legend>Scope details</legend><div className="vai-form-grid">{input('headcount', 'Headcount', 'number', { min: 0, step: 1 })}{input('active_customers', 'Active customers', 'number', { min: 0, step: 1 })}{input('integrations', 'Integrations')}</div></fieldset>
    {Number(draft.active_customers) >= 1000000 && <p className="vai-discovery">One million active customers calls for enterprise discovery. No price is set automatically.</p>}
    {error && <p role="alert" className="vai-error">{error}</p>}
    <div className="vai-form-actions"><button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save deal'}</button></div>
  </form>
}

export function DealsPage({ state, owner, token, refresh, view, saveDeal = saveVaiDeal }) {
  const period = useReportingPeriod(todayIso())
  const [quick, setQuick] = useState('all')
  const [selected, setSelected] = useState(null)
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const source = state.deals
  const allowed = owner && state.canWrite && ['ok', 'empty'].includes(source.access)
  const rows = quickView(source.rows.filter((row) => dealInPeriod(row, period, view)), quick).sort((a, b) => String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || '')))
  const total = totalsByCurrency(rows.filter((row) => row.deal_status === 'Closed won'))
  const pricing = proposedPricing(state.pricing.access === 'ok' ? state.pricing.rows : [])
  async function save(input) {
    setBusy(true); setError('')
    try {
      await saveDeal(token, input, { id: editing?.id || null, links: { clients: state.links.filter((row) => row.kind === 'client'), prospects: state.links.filter((row) => row.kind === 'prospect') } })
      await refresh(); setEditing(null); setSelected(null)
    } catch (cause) { setError(cause.message) } finally { setBusy(false) }
  }
  return <section className="vai-deals" aria-label={view === 'delivery' ? 'VAI delivery' : 'VAI deals'}>
    <header className="vai-heading"><div><h2>{view === 'delivery' ? 'Delivery' : 'Deals'}</h2><p>{period.label} · {view === 'delivery' ? 'One record follows each deal through delivery.' : 'Private VAI pipeline and agreed billing.'}</p></div>{allowed && <button className="btn btn-primary" type="button" onClick={() => { setEditing({}); setError('') }}>Add deal</button>}</header>
    {source.access === 'blocked' || source.access === 'error' ? <p className="vai-denied" role="status">{source.message || 'Deals are not visible to this account.'}</p> : <>
      <div className="vai-quick" aria-label="Quick views">{[['all', 'All'], ['closed', 'Closed won'], ['delivery', 'In delivery'], ['delivered', 'Delivered']].map(([key, label]) => <button key={key} type="button" aria-pressed={quick === key} onClick={() => setQuick(key)}>{label}</button>)}</div>
      <div className="vai-summary"><span>{rows.length} {rows.length === 1 ? 'deal' : 'deals'}</span>{total.length ? total.map(([currency, amount]) => <span key={currency}>Closed won · {displayDealMoney(amount, currency)}</span>) : <span>Closed won · —</span>}</div>
      <div className="tbl-scroll vai-table"><table className="data"><thead><tr><th>Client</th><th>Deal status</th><th>Delivery status</th><th>Tier</th><th>Closed amount</th><th>{view === 'delivery' ? 'Target go-live' : 'Close date'}</th><th>Next step</th></tr></thead><tbody>{rows.length ? rows.map((row) => <tr key={row.id} className="is-clickable" tabIndex={0} onClick={() => setSelected(row)} onKeyDown={(event) => { if (event.key === 'Enter') setSelected(row) }}><td><strong>{row.client_name}</strong></td><td><StatusPill value={row.deal_status} /></td><td><StatusPill value={row.delivery_status} /></td><td>{row.vpms_tier || '—'}</td><td>{displayDealMoney(row.closed_amount, row.currency)}</td><td>{displayDealDate(view === 'delivery' ? row.target_go_live : row.close_date)}</td><td>{row.next_step || '—'}</td></tr>) : <tr><td colSpan="7">No deals in this view and date range.</td></tr>}</tbody></table></div>
      <div className="vai-mobile-cards">{rows.map((row) => <button type="button" key={row.id} className="vai-mobile-card" onClick={() => setSelected(row)}><strong>{row.client_name}</strong><div><StatusPill value={row.deal_status} /><StatusPill value={row.delivery_status} /></div><small>{row.vpms_tier || 'Tier not agreed'} · {displayDealMoney(row.closed_amount, row.currency)}</small></button>)}</div>
    </>}
    <VaiDialog title={selected?.client_name || 'Deal details'} description="Deals and delivery share this record." open={Boolean(selected)} onClose={() => setSelected(null)}><div className="vai-details">{selected && <><dl>{FIELDS.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{dealDisplay(selected, key)}</dd></div>)}<div><dt>Client ID</dt><dd>{selected.client_id || '—'}</dd></div><div><dt>Deposit due · {pricing.find((row) => row.tier === selected.vpms_tier)?.deposit_pct ?? 40}%</dt><dd>{displayDealMoney(depositDue(selected, pricing.find((row) => row.tier === selected.vpms_tier)), selected.currency)}</dd></div></dl>{allowed && <button className="btn btn-primary" type="button" onClick={() => { setEditing(selected); setSelected(null); setError('') }}>Edit deal</button>}</>}</div><button className="btn btn-ghost" type="button" onClick={() => setSelected(null)}>Close</button></VaiDialog>
    <VaiDialog title={editing?.id ? 'Edit deal' : 'Add deal'} description="Payment and sign-off do not change delivery status automatically." open={Boolean(editing)} onClose={() => setEditing(null)}>{editing && <DealForm key={editing.id || 'new'} initial={editing} links={state.links} onSave={save} onCancel={() => setEditing(null)} busy={busy} error={error} />}</VaiDialog>
  </section>
}

function PricingPage({ state, owner, token, refresh, savePricing = saveVaiPricing }) {
  const [editing, setEditing] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const rows = proposedPricing(state.pricing.access === 'ok' ? state.pricing.rows : [])
  const allowed = owner && state.canWrite && ['ok', 'empty'].includes(state.pricing.access)
  async function save(event) {
    event.preventDefault(); setBusy(true); setError('')
    try { await savePricing(token, Object.fromEntries(new FormData(event.currentTarget))); await refresh(); setEditing(null) }
    catch (cause) { setError(cause.message) } finally { setBusy(false) }
  }
  return <section className="vai-deals"><header className="vai-heading"><div><h2>Pricing settings</h2><p>Proposed Zambia bands in ZMW. Quotes and contracts use each client’s agreed currency.</p></div></header>
    {state.pricing.access === 'blocked' || state.pricing.access === 'error' ? <p className="vai-denied" role="status">{state.pricing.message || 'Pricing settings are not visible to this account.'}</p> : <><div className="tbl-scroll"><table className="data"><thead><tr><th>Tier</th><th>Proposed ZMW band</th><th>Deposit</th><th>Build</th><th>Testing/refinement</th><th>Rollout window</th><th /></tr></thead><tbody>{rows.map((row) => <tr key={row.tier}><td><strong>{row.tier}</strong></td><td>ZMW {Number(row.min_zmw).toLocaleString('en-GB')} – {row.max_zmw == null ? 'and above' : Number(row.max_zmw).toLocaleString('en-GB')}</td><td>{row.deposit_pct}%</td><td>{row.build_days} days</td><td>{row.testing_days} days</td><td>{row.rollout_days} days</td><td>{allowed && <button type="button" className="btn btn-ghost" onClick={() => { setEditing(row); setError('') }}>Edit</button>}</td></tr>)}</tbody></table></div><p className="vai-pricing-note">These are proposals, not approved price rules. One million active customers starts enterprise discovery. The rollout window is separate; its timing is agreed per deal.</p></>}
    <VaiDialog title={`Edit ${editing?.tier || ''} proposal`} open={Boolean(editing)} onClose={() => setEditing(null)}>{editing && <form className="vai-form" onSubmit={save}><input type="hidden" name="tier" value={editing.tier} />{[['min_zmw', 'Minimum ZMW'], ['max_zmw', 'Maximum ZMW'], ['deposit_pct', 'Deposit %'], ['build_days', 'Build days'], ['testing_days', 'Testing/refinement days'], ['rollout_days', 'Rollout days']].map(([key, label]) => <label key={key}>{label}<input name={key} type="number" min="0" step={key.includes('days') ? '1' : '0.01'} defaultValue={editing[key] ?? ''} /></label>)}{error && <p role="alert" className="vai-error">{error}</p>}<div className="vai-form-actions"><button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></div></form>}</VaiDialog>
  </section>
}

export default function VaiDealsWorkspace({ business, token = '', user, previewState = null, previewActions = null }) {
  const [state, setState] = useState(null)
  const [brandPreview, setBrandPreview] = useState(false)
  const [failure, setFailure] = useState('')
  const owner = user?.username === OWNER_USERNAME
  const refresh = useCallback(async () => {
    if (previewActions) return previewActions.refresh?.()
    const next = await loadVaiDeals(token)
    setState(next); setFailure('')
  }, [token, previewActions])
  useEffect(() => {
    if (previewState) return undefined
    let cancelled = false
    loadVaiDeals(token).then((next) => { if (!cancelled) { setState(next); setFailure('') } }).catch(() => { if (!cancelled) setFailure('Deal records could not be loaded.') })
    return () => { cancelled = true }
  }, [token, previewState])
  const data = previewState || state || EMPTY
  const message = previewState ? '' : failure || (state ? '' : 'Loading deal permissions.')
  const page = (view) => message ? <p className="vai-denied" role="status">{message}</p> : <DealsPage state={data} owner={owner} token={token} refresh={refresh} view={view} saveDeal={previewActions?.saveDeal} />
  return <><div className="wrap vai-brand-preview"><span>{brandPreview ? 'Vidma Technologies · internal preview' : business.name}</span>{owner && <button type="button" className="btn btn-ghost" onClick={() => setBrandPreview((value) => !value)}>{brandPreview ? 'Show current name' : 'Preview Vidma Tech name'}</button>}{brandPreview && <small>Vidma AI is the assistant showcase for what this business can build.</small>}</div><BusinessWorkspace business={business} token={token} model={previewActions?.businessModel} extraTabs={['Deals', 'Delivery', 'Pricing settings']} extraPages={[<div key="deals">{page('deals')}</div>, <div key="delivery">{page('delivery')}</div>, <div key="pricing">{message ? <p className="vai-denied" role="status">{message}</p> : <PricingPage state={data} owner={owner} token={token} refresh={refresh} savePricing={previewActions?.savePricing} />}</div>]} /></>
}
