import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { validReconciliation, validSupplement } from './veEvidence.js'
import SlideTabs from './SlideTabs.jsx'
import { PageFooter } from './Donut.jsx'
import { VeFormat } from './veFormat.js'
import { ColumnLabel } from './icons.jsx'
import { categoryLabel, formatMoney, formatRate } from './bankBudget.js'
import { StandardMarketing, StandardOverview } from './businessPanels.jsx'
import { glanceFromVe } from './businessSources.js'
import { useReportingPeriod } from './TimeframePopover.jsx'
import { periodBounds } from './reportingPeriod.js'
import { accountLeaders, accountPerformance, ltvCacStatus, observedRevenueLtv, transactionAssociation } from './veDashboardMetrics.js'
import { AddCustomer, AddFamilyAccount, AddFundTransaction, CategoryBudgets, PlannedPosts } from './VeActionForms.jsx'
import { COPY, activeCustomerCount, buildWorkspace, createVeClient, customerResultMessage, customersDue, emptySources, fetchVeWorkspace, filterCustomers, formatK, fundMovements, fundsGrouped, fundsInPeriod, moneySoFar, paymentAccounts, receivedInPeriod, subscriptionsThisWeek, todayIso, whatsappHref } from './veData.js'
import './veWorkspace.css'

function Panel({ title, children, note }) {
  return (
    <section className="card" style={{ marginBottom: 16 }}>
      <div className="card-head"><h2>{title}</h2></div>
      <div className="card-body">
        {note && <p className="stat-desc">{note}</p>}
        {children}
      </div>
    </section>
  )
}

function Message({ children }) {
  return <p className="empty">{children}</p>
}

function StatusMark({ value }) {
  const key = String(value || '').toLowerCase()
  const tone = /inactive|disconnected/.test(key) ? 'amber' : /active|connected|paid/.test(key) ? 'green' : 'na'
  return <span className={`ve-status ${tone}`}><i />{value}</span>
}

function PaidMark({ value }) {
  if (/^unpaid$/i.test(String(value || '').trim())) return <StatusChip value={value} />
  return <StatusMark value={value} />
}

function StatusChip({ value }) {
  const key = String(value || '').toLowerCase()
  const tone = key === 'overdue' ? 'red' : /unpaid|inactive|disconnected/.test(key) ? 'amber' : /active|connected|paid|published|scheduled/.test(key) ? 'green' : 'na'
  return <span className={`chip ${tone}`}>{value}</span>
}

function DataTable({ columns, rows, empty, onRow }) {
  return (
    <div className="tbl-scroll">
      <table className="data">
        <thead><tr>{columns.map((column) => <th key={column.key} className={column.className}>{column.label}</th>)}</tr></thead>
        <tbody>
          {rows.length ? rows.map((row) => (
            <tr
              key={row.id}
              className={onRow ? 'is-clickable' : undefined}
              tabIndex={onRow ? 0 : undefined}
              onClick={onRow ? () => onRow(row) : undefined}
              onKeyDown={onRow ? (event) => { if (event.key === 'Enter') onRow(row) } : undefined}
            >{columns.map((column) => <td key={column.key} className={column.className}>{column.cell(row)}</td>)}</tr>
          )) : <tr><td colSpan={columns.length}>{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

const PAYMENT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function paymentDate(value) {
  const iso = String(value || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return ''
  const [year, month, day] = iso.split('-').map(Number)
  return `${day} ${PAYMENT_MONTHS[month - 1]} ${year}`
}

function displayDate(value) {
  return paymentDate(value) || value
}

function sentenceCase(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase()
}

function SearchIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
}

function ClearIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
}

export function SearchField({ id, label, placeholder, value, onChange }) {
  return (
    <div className="ve-search">
      <SearchIcon />
      <label className="sr-only" htmlFor={id}>{label}</label>
      <input id={id} aria-label={label} placeholder={placeholder || label} type="search" value={value} onChange={(event) => onChange(event.target.value)} />
      <button type="button" className="ve-search-clear" hidden={value ? undefined : true} aria-label="Clear search" onClick={() => onChange('')}>
        <ClearIcon />
      </button>
    </div>
  )
}

function slotButton(row, onOpen) {
  const count = `${row.slotsTaken}/${row.slotsTotal}`
  return <button type="button" className="btn btn-ghost btn-sm slot-count" aria-haspopup="dialog" aria-label={`Slots for ${row.owner}, ${count}`} onClick={() => onOpen(row)}>{count}</button>
}

function accessMessage(access, empty, blocked) {
  if (access === 'blocked') return blocked
  if (access === 'error') return COPY.loadError
  if (access === 'signed-out') return COPY.signedOut
  if (access === 'unconfigured') return COPY.unconfigured
  if (access !== 'ok') return empty
  return ''
}

export function FamilyModal({ account, onClose }) {
  const panelRef = useRef(null)
  useEffect(() => {
    if (!account) return undefined
    const opener = document.activeElement
    const panel = panelRef.current
    const closeButton = panel?.querySelector('[data-family-close]')
    closeButton?.focus()
    function onKey(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab' || !panel) return
      const focusable = [...panel.querySelectorAll('button, [href], input, select, textarea')].filter((node) => !node.hasAttribute('disabled'))
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [account, onClose])
  if (!account) return null
  const titleId = `family-members-${account.id || 'account'}`
  const taken = Number.isFinite(account.slotsTaken) ? account.slotsTaken : account.members.length
  const total = Number.isFinite(account.slotsTotal) ? account.slotsTotal : account.members.length
  const dialog = (
    <div className="vh-modal">
      <button type="button" className="vh-modal-backdrop" aria-label="Close family members" onClick={onClose} />
      <section ref={panelRef} className="card vh-modal-panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="card-head">
          <div>
            <h2 id={titleId} className="family-modal-title">{account.plan}</h2>
            <p className="family-modal-sub">Owner · {account.owner} · {taken} of {total} slots</p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" data-family-close onClick={onClose}>Close</button>
        </div>
        <div className="card-body">
          {account.members.length ? (
            <>
              <div className="member-table tbl-scroll">
                <table className="data">
                  <thead><tr><th>Name</th><th>Slot</th><th>Last payment</th><th className="num">Amount</th></tr></thead>
                  <tbody>
                    {account.members.map((member) => (
                      <tr key={`${member.cid}-${member.slot}`}>
                        <td>{member.name}</td>
                        <td>{member.slot}</td>
                        <td>{member.lastPayment ? paymentDate(member.lastPayment.date) : 'No payment recorded'}</td>
                        <td className="num">{member.lastPayment ? formatK(member.lastPayment.amount) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="member-cards record-cards">
                {account.members.map((member) => (
                  <li key={`${member.cid}-${member.slot}`} className="record-card">
                    <div className="record-line">
                      <strong>{member.name}</strong>
                      <span className="num">{member.lastPayment ? formatK(member.lastPayment.amount) : '—'}</span>
                    </div>
                    <p className="record-meta">Slot {member.slot} · {member.lastPayment ? paymentDate(member.lastPayment.date) : 'No payment recorded'}</p>
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="empty">No one is connected.</p>}
        </div>
      </section>
    </div>
  )
  if (typeof document === 'undefined') return dialog
  return createPortal(dialog, document.querySelector('.vh-app') || document.body)
}

function AccountTable({ accounts, empty, onOpen }) {
  if (!accounts.length) return <Message>{empty}</Message>
  const columns = [
    { key: 'owner', label: <ColumnLabel icon="users">Account owner</ColumnLabel>, cell: (row) => row.owner },
    { key: 'plan', label: <ColumnLabel icon="package">Plan</ColumnLabel>, cell: (row) => row.plan },
    { key: 'status', label: <ColumnLabel icon="activity">Status</ColumnLabel>, cell: (row) => <StatusMark value={row.activity} /> },
    { key: 'due', label: <ColumnLabel icon="calendar">Due date</ColumnLabel>, cell: (row) => displayDate(row.dueDate) },
    { key: 'slots', label: <ColumnLabel icon="layers">Slots</ColumnLabel>, cell: (row) => slotButton(row, onOpen) },
    { key: 'paid', label: <ColumnLabel icon="receipt">Account paid</ColumnLabel>, cell: (row) => <PaidMark value={row.paidStatus} /> },
  ]
  return (
    <>
      <div className="family-table"><DataTable rows={accounts} empty={empty} columns={columns} /></div>
      <ul className="family-cards record-cards">
        {accounts.map((row) => (
          <li key={row.id} className="record-card account-card">
            <div className="record-line">
              <div className="record-title">
                <strong>{row.owner}</strong>
                <StatusMark value={row.activity} />
                <PaidMark value={row.paidStatus} />
              </div>
              {slotButton(row, onOpen)}
            </div>
            <p className="record-meta">{row.plan} · {displayDate(row.dueDate)}</p>
          </li>
        ))}
      </ul>
    </>
  )
}

function Tile({ label, value, quiet = false }) {
  return <section className="card"><div className="card-body"><div className={`stat-num${quiet ? ' is-quiet' : ''}`}>{value}</div><div className="stat-desc">{label}</div></div></section>
}

function Overview({ model }) {
  const period = useReportingPeriod(model.today)
  const familyReadable = model.access.familyAccounts === 'ok' || model.access.familyAccounts === 'empty'
  const customersReadable = model.access.customers === 'ok' || model.access.customers === 'empty'
  const held = moneySoFar(model.bankAccounts, model.bankTransactions, model.access, period.end)
  const money = held == null ? '—' : (held || 'No bank account connected')
  return (
    <>
      <section className="ve-summary" aria-label="Summary">
        <Tile label="Active accounts" value={familyReadable ? model.activeAccounts.length : '—'} />
        <Tile label="Accounts ready to activate" value={familyReadable ? model.inactiveAccounts.length : '—'} />
        <Tile label="Active customers" value={customersReadable ? activeCustomerCount(model.customers) : '—'} />
        <Tile label="Money so far" value={money} quiet={!held} />
        <Tile label="Customers due" value={customersReadable ? customersDue(model.customers, period).length : '—'} />
      </section>
      <StandardOverview model={glanceFromVe(model)} />
    </>
  )
}

export function ProviderReconciliation({ model }) {
  const [fid, setFid] = useState('')
  const [month, setMonth] = useState('')
  const data = model.reconciliation
  const title = model.displaySnapshot ? 'Stored operational evidence' : 'Monthly provider reconciliation'
  if (!data && model.displaySnapshot) return null
  if (!data) return <Panel title={title}><Message>{model.reconciliationAccess === 'blocked' ? 'Reconciliation is not visible to this account.' : 'Owner-confirmed activity and Boaz reconciliation are unavailable. Existing account labels are preserved, not owner-confirmed.'}</Message></Panel>
  if (!validReconciliation(data)) return <Panel title={title}><Message>Reconciliation unavailable — malformed or incomplete evidence. Supplement absent or stale. Continuity confirmation absent or stale. Counts and detail are not validated; not evidence of no payment.</Message></Panel>
  const accounts = data.accounts || []
  const cycles = (data.cycles || []).filter(row => (!fid || String(row.fid) === fid) && (!month || row.expected_date.slice(0, 7) === month))
  const summary = data.summary || {}
  const supplement = data.finance_supplement
  const evidence = supplement?.summary || {}
  const active = [1,2,3,4,5,6,8,9,10,11,13,14,16,18]
  const original = [1,2,3,4,5,8,10,11,13,14,16]
  const currentPayload = data.version === 1 && data.as_of === '2026-11-14'
    && Object.keys(data.confirmed_activity || {}).length === 18
    && Array.from({length:18},(_,i)=>i+1).every(id => data.confirmed_activity[id] === (active.includes(id) ? 'Active' : 'Inactive'))
    && data.cycles?.length === 56 && summary.expected_cycles === 56
    && new Set(data.cycles.map(row => `${row.fid}:${row.expected_date}`)).size === 56
    && data.cycles.every(row => original.includes(Number(row.fid)))
  const ownerContinuity = currentPayload
    && data.historical_continuity === 'Original eleven continuous since anchors owner-confirmed; not new 6/9/18'
    && original.every(id => accounts.find(row => Number(row.fid) === id)?.continuous_from_anchor_owner_confirmed === true)
    && [6,9,18].every(id => accounts.find(row => Number(row.fid) === id)?.continuous_from_anchor_owner_confirmed === false)
  const currentSupplement = currentPayload && validSupplement(supplement)
    && supplement?.source === 'actual Boaz boaz-supplement-report.json'
    && supplement.sha256 === 'b704c3f39eb3f6bb605275a5b571b90e544144960087a5669a4032e7ec395660'
    && evidence.incoming_tid_groups_including_invalid === 397
    && evidence.groups_matching_exact_order_tid === 201 && evidence.groups_with_order_amount_match === 181
    && evidence.exact_tid_groups_with_amount_mismatch === 20 && evidence.groups_with_current_product_slot === 67
    && evidence.groups_with_current_active_product_slot === 64
    && evidence.payment_verifications_performed === 0 && evidence.historically_proven_family_allocations === 0
    && supplement.customer_cash_links?.length === 397
    && supplement.customer_cash_links.every(row => row.verified === false && row.historical_connection_proven === false)
  const continuity = ownerContinuity && currentSupplement
  return <Panel title={title} note={`Owner activity as of ${data.as_of}. ${currentSupplement ? 'Finance evidence reviewed by actual Boaz; not payment verification by Nathan.' : 'Supplement absent or stale — current Boaz evidence not validated.'}`}>
    <p>{Object.values(data.confirmed_activity || {}).filter(value => value === 'Active').length} owner-confirmed active · {Object.values(data.confirmed_activity || {}).filter(value => value === 'Inactive').length} owner-confirmed inactive · {Object.keys(data.preserved_activity || {}).length} preserved without confirmation.</p>
    <p>{summary.expected_cycles ?? 'Unknown'} expected cycles · {summary.cycles_with_candidate_evidence ?? 'Unknown'} with candidate evidence · {summary.unreconciled_cycles ?? 'Unknown'} unreconciled.</p>
    <p><strong>Actual paid count: Unknown</strong> · Actual paid total: Unknown · Truly missing payments: Unknown.</p>
    <p className="stat-desc">Provisional due-date anniversaries through {data.as_of}, inclusive. Anchors remain unchanged. {continuity ? 'Original eleven continuously active from stored anchors: owner-confirmed. This is the owner assertion, not independently verified historical service or finance proof; display requires valid current supplemental evidence. New fids 6/9/18 have no confirmed historical continuity.' : 'Continuity confirmation absent or stale — historical service continuity is not established by this event.'} Activity does not prove monthly payment or debt. Candidates are unallocated retrieval aids, may recur across accounts, and must not be summed. No settled match verified is not evidence of no payment.</p>
    {currentSupplement ? <p>Review status: HOLD — Boaz supplement consumed; no new payment verifications. {evidence.groups_matching_exact_order_tid} exact-TID candidates, NOT verified payments; {evidence.groups_with_order_amount_match} amount-concordant, {evidence.exact_tid_groups_with_amount_mismatch} amount mismatches. {evidence.groups_with_current_product_slot} current links, {evidence.groups_with_current_active_product_slot} active; not historical allocations. Zero historically proven allocations. Incoming cash is not provider expense proof.</p> : <p>Review status: HOLD — Supplement absent or stale. Current candidate figures and CSV coverage are not validated.</p>}
    {currentSupplement && <p>Both MTN and Airtel CSV exports found and deduped; no duplicate PDF requirement blocks this nonfinancial UI. Coverage incomplete. Historical estimates unavailable; actual paid and missing totals unknown.</p>}
    {continuity && <p>fid6 annual, future anchor 2027-01-15; fid9 future anchor 2026-12-05; fid18 null anchor. No invented cycles.</p>}
    <div className="vh-actions" style={{ flexWrap: 'wrap', marginBottom: 16 }}>
      <label style={{ maxWidth: '100%' }}>Account<select style={{ maxWidth: '100%' }} aria-label="Reconciliation account" value={fid} onChange={event => setFid(event.target.value)}><option value="">All account anchors</option>{accounts.map(row => <option key={row.fid} value={String(row.fid)}>FID {row.fid} · {row.product} · anchor {row.due_date_unchanged || 'Unknown'}</option>)}</select></label>
      <label>Expected month<select aria-label="Reconciliation month" value={month} onChange={event => setMonth(event.target.value)}><option value="">All anniversary months</option>{[...new Set((data.cycles || []).map(row => row.expected_date.slice(0, 7)))].sort().map(value => <option key={value}>{value}</option>)}</select></label>
    </div>
    <DataTable rows={cycles.map(row => ({ ...row, id: row.cycle_key }))} empty="No expected cycles in this selection; not a payment finding." columns={[
      { key: 'fid', label: 'FID / plan', cell: row => <>{row.fid} · {accounts.find(account => account.fid === row.fid)?.product || 'Unknown'}</> },
      { key: 'anchor', label: 'Unchanged anchor', cell: row => accounts.find(account => account.fid === row.fid)?.due_date_unchanged || 'Unknown' },
      { key: 'expected', label: 'Expected anniversary', cell: row => row.expected_date },
      { key: 'candidate', label: 'Candidate evidence', cell: row => [...(row.ledger_candidate_expense_ids || []).map(id => `Ledger #${id}`), ...(row.unallocated_bank_candidate_handles || [])].join(', ') || 'None found in reviewed sources' },
      { key: 'classification', label: 'Classification', cell: row => (row.ledger_candidate_expense_ids?.length || row.unallocated_bank_candidate_handles?.length) ? 'Candidate only · Unreconciled' : 'Unreconciled' },
      { key: 'verified', label: 'Boaz-verified settled match', cell: () => 'No settled match verified' },
      { key: 'estimated', label: 'Historical estimate', cell: () => 'Historical estimate unavailable' },
      { key: 'fx', label: 'Billing currency / FNB rate / fees', cell: () => 'USD confirmed / historical FNB FX and fees unknown' },
    ]} />
    <details><summary>Customer cash / order / current-slot candidates</summary>
      <p>{currentSupplement ? 'Actual Boaz supplemental evidence. All HOLD, not verified payments.' : 'Unvalidated supplemental detail — source attribution and current totals are not established.'} Current membership is not historical allocation. Incoming cash does not prove provider settlement. No candidate totals summed.</p>
      <DataTable rows={(currentSupplement ? supplement.customer_cash_links : []).map(row => ({...row, id:row.key}))} empty="Supplemental detail unavailable — malformed, stale or unattested evidence; not evidence of no customer cash." columns={[
        {key:'tid',label:'Literal evidence key / provider',cell:row => row.key + ' · ' + row.provider},
        {key:'order',label:'Candidate order / customer / product',cell:row => (row.orders || []).map(order => [order.oid,order.cid || 'Unresolved cid',order.product].join(' / ')).join('; ') || 'No exact order TID'},
        {key:'slots',label:'Current same-product family / slot',cell:row => (row.current_slots || []).map(slot => [slot.cid,'FID '+slot.fid,'slot '+slot.slot].join(' / ')).join('; ') || 'No current same-product slot'},
        {key:'amount',label:'Amount concordance',cell:row => row.amount_match ? 'Candidate amount concordant' : 'Not concordant or no order'},
        {key:'verified',label:'Boaz verification / history',cell:() => 'HOLD · not verified · Historical allocation: unproven'},
      ]}/>
    </details>
    <p className="stat-desc">Historical costs remain unavailable: {currentPayload && data.source_currency === 'USD owner-confirmed' ? 'USD confirmed' : 'Currency confirmation unavailable'}; per-account invoices, service periods, transaction-specific historical FNB conversion and fees are not established. Current public list prices and published fee tariffs are not historical account costs. No estimates posted as expenses. {currentSupplement ? 'Source: owner instruction 2026-11-14; actual Boaz original finance report plus boaz-supplement-report.json and validation 2026-11-14.' : 'Current Boaz supplement source not validated.'}</p>
  </Panel>
}

function FamilyAccounts({ model }) {
  const [account, setAccount] = useState(null)
  const [query, setQuery] = useState('')
  const [activity, setActivity] = useState('All')
  const closeAccount = useCallback(() => setAccount(null), [])
  const period = useReportingPeriod(model.today)
  const ordersReadable = model.access.orders === 'ok' || model.access.orders === 'empty'
  const received = ordersReadable ? receivedInPeriod(model.income, period) : null
  const message = accessMessage(model.access.familyAccounts, COPY.familyEmpty, COPY.familyBlocked)
  const plansMessage = accessMessage(model.access.products, COPY.plansEmpty, COPY.plansEmpty)
  const rows = [...model.accounts].filter((row) => {
    const matchesActivity = activity === 'All' || row.activity === activity
    const text = [row.owner, row.plan, row.id, row.names].join(' ').toLowerCase()
    return matchesActivity && text.includes(query.trim().toLowerCase())
  }).sort((a, b) => a.owner.localeCompare(b.owner) || a.plan.localeCompare(b.plan) || a.id.localeCompare(b.id))
  return (
    <div className="family-accounts">
      <h2 className="sr-only">Family accounts</h2>
      <section className="card family-received">
        <div className="card-body">
          <div className="stat-num">{received == null ? '—' : formatK(received)}</div>
          <div className="stat-desc">Received · {period.label}</div>
          {!ordersReadable && <p className="stat-desc">{accessMessage(model.access.orders, '', COPY.ordersBlocked)}</p>}
        </div>
      </section>
      <FamilyModal account={account} onClose={closeAccount} />
      {message ? <Message>{message}</Message> : (
        <Panel title="Family accounts">
          <div className="ve-toolbar">
            <SearchField id="ve-family-search" label="Search family accounts" placeholder="Search owner, plan or member" value={query} onChange={setQuery} />
            <label className="ve-filter">Status <select aria-label="Filter family accounts by status" value={activity} onChange={(event) => setActivity(event.target.value)}><option>All</option><option>Active</option><option>Inactive</option></select></label>
          </div>
          <AccountTable accounts={rows} empty={query || activity !== 'All' ? 'No family accounts match these filters.' : COPY.familyEmpty} onOpen={setAccount} />
        </Panel>
      )}
      <Panel title="Plans">
        {plansMessage || !model.products.length ? <Message>{plansMessage || COPY.plansEmpty}</Message> : (
          <>
            <div className="family-table">
              <DataTable
                rows={model.products}
                empty={COPY.plansEmpty}
                columns={[
                  { key: 'name', label: 'Plan', cell: (row) => row.name },
                  { key: 'category', label: 'Category', cell: (row) => sentenceCase(row.category) },
                  { key: 'slots', label: 'Slots', cell: (row) => (row.shared ? `${row.slots ?? '—'} shared` : 'Not shared') },
                  { key: 'price', className: 'num', label: 'Price', cell: (row) => (row.price == null ? 'Not recorded' : formatK(row.price)) },
                  { key: 'status', label: 'Status', cell: (row) => <StatusChip value={row.active ? 'Active' : 'Inactive'} /> },
                ]}
              />
            </div>
            <ul className="family-cards record-cards">
              {model.products.map((row) => (
                <li key={row.id} className="record-card">
                  <div className="record-line">
                    <strong>{row.name}</strong>
                    <span className="num">{row.price == null ? 'Not recorded' : formatK(row.price)}</span>
                  </div>
                  <p className="record-meta">{sentenceCase(row.category)} · {row.shared ? `${row.slots ?? '—'} shared` : 'Not shared'} · {row.active ? 'Active' : 'Inactive'}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
    </div>
  )
}

function WhatsAppLink({ row }) {
  const href = whatsappHref(row)
  return href
    ? <a className="btn btn-primary btn-sm" href={href} target="_blank" rel="noopener noreferrer">WhatsApp</a>
    : <button type="button" className="btn btn-ghost btn-sm" disabled>WhatsApp</button>
}

function Customers({ model }) {
  const [status, setStatus] = useState('All')
  const [query, setQuery] = useState('')
  const message = accessMessage(model.access.customers, '', COPY.customersBlocked)
  const statuses = [...new Set(model.customers.map((row) => row.status))]
  const rows = filterCustomers(model.customers, { status, query })
  const emptyCopy = customerResultMessage(query, rows.length)
  return (
    <>
      <h2 className="sr-only">Customers</h2>
      {message ? <Message>{message}</Message> : (
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="card-head" style={{ flexWrap: 'wrap' }}>
            <h2 className="sr-only">Customer list</h2>
            <div className="vh-actions" style={{ marginLeft: 'auto' }}>
              <SearchField id="ve-customer-search" label="Search customers" placeholder="Search customers" value={query} onChange={setQuery} />
              <div className="field" style={{ margin: 0, minWidth: 160, maxWidth: 220 }}>
                <label htmlFor="ve-customer-status">Status</label>
                <select id="ve-customer-status" aria-label="Customer status" value={status} onChange={(event) => setStatus(event.target.value)}>
                  <option>All</option>
                  {statuses.map((item) => <option key={item}>{item}</option>)}
                </select>
              </div>
            </div>
          </div>
          <div className="card-body">
            <div className="ve-customer-table">
            <DataTable
              rows={rows}
              empty={emptyCopy}
              columns={[
                { key: 'name', label: <ColumnLabel icon="user">Name</ColumnLabel>, cell: (row) => row.name },
                { key: 'due', label: <ColumnLabel icon="calendar">Due date</ColumnLabel>, cell: (row) => row.dueDate },
                { key: 'products', label: <ColumnLabel icon="package">Products</ColumnLabel>, cell: (row) => row.products },
                { key: 'status', label: <ColumnLabel icon="activity">Status</ColumnLabel>, cell: (row) => <StatusMark value={row.status} /> },
                { key: 'last', label: <ColumnLabel icon="receipt">Last payment</ColumnLabel>, cell: (row) => row.lastPayment?.date || 'No payment recorded' },
                { key: 'lastAmount', label: <ColumnLabel icon="wallet">Last amount</ColumnLabel>, cell: (row) => row.lastPayment ? formatK(row.lastPayment.amount) : '—' },
                { key: 'spent', label: <ColumnLabel icon="wallet">LTV</ColumnLabel>, cell: (row) => formatK(row.totalSpent) },
                { key: 'whatsapp', label: <ColumnLabel icon="message">WhatsApp</ColumnLabel>, cell: (row) => <WhatsAppLink row={row} /> },
              ]}
            />
            </div>
            <ul className="ve-customer-cards record-cards">
              {rows.length ? rows.map((row) => (
                <li key={row.id} className="record-card ve-customer-card">
                  <div className="record-line">
                    <strong>{row.name}</strong>
                    <StatusMark value={row.status} />
                  </div>
                  <p className="record-meta">{row.products}</p>
                  <p className="record-meta">{row.lastPayment ? `Last payment ${paymentDate(row.lastPayment.date)} · ${formatK(row.lastPayment.amount)}` : 'No payment recorded'}</p>
                  <p className="record-meta">LTV {formatK(row.totalSpent)}</p>
                  <WhatsAppLink row={row} />
                </li>
              )) : <li className="record-card"><p className="empty">{emptyCopy}</p></li>}
            </ul>
          </div>
        </section>
      )}
    </>
  )
}

function moneyLabel(account) {
  if (account.balance == null) return '—'
  return account.currency === 'USD' ? formatMoney(account.balance, 'USD') : formatK(account.balance)
}

function Accounts({ model, token, onCreated, open, onClose }) {
  const access = model.access.bankAccounts
  const readable = access === 'ok' || access === 'empty'
  const [newAccounts, setNewAccounts] = useState([])
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const rows = [...(readable && access === 'ok' ? paymentAccounts(model.bankAccounts, model.bankTransactions) : []), ...newAccounts]
  async function addAccount(event) {
    event.preventDefault()
    if (saving) return
    const values = Object.fromEntries(new FormData(event.currentTarget).entries())
    const label = String(values.label || '').trim()
    if (!label) { setProblem('Enter an account name.'); return }
    if (rows.some((row) => row.name.toLowerCase() === label.toLowerCase() && row.currency === values.currency)) { setProblem('This account name and currency already exist.'); return }
    const client = createVeClient(import.meta.env, token)
    if (!client) { setProblem('Sign in to add a fund account.'); return }
    setSaving(true); setProblem('')
    try {
      const result = await client.from('ve_bank_accounts').insert({ label, bank: values.bank, currency: values.currency, account_last4: String(values.account_last4 || '').trim() || null, opening_balance: values.opening_balance === '' ? null : Number(values.opening_balance) }).select('id,label,bank,currency,account_last4,opening_balance').single()
      if (result.error) { setProblem(`Could not add account: ${result.error.message}`); return }
      setNewAccounts((old) => [...old, { id: String(result.data.id), name: result.data.label, currency: result.data.currency, last4: result.data.account_last4, balance: result.data.opening_balance == null ? null : Number(result.data.opening_balance) }])
      await onCreated()
      setNewAccounts([])
      onClose()
    } catch (error) { setProblem(`Could not add account: ${error.message}`) } finally { setSaving(false) }
  }
  const period = useReportingPeriod(model.today)
  const { start, end } = periodBounds(period)
  const performance = accountPerformance(rows, model.bankTransactions, start, end)
  return (
    <>
      <h2 className="sr-only">Accounts</h2>
      {readable && token && open ? <section className="card ve-account-add"><div className="card-head"><h2>New fund account</h2><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button></div><div className="card-body"><form onSubmit={addAccount} className="ve-account-form"><label>Name<input name="label" required placeholder="e.g. First Capital Bank Dollar" /></label><label>Provider<select name="bank"><option>Airtel</option><option>MTN</option><option>FNB</option><option>First Capital Bank</option></select></label><label>Currency<select name="currency"><option>ZMW</option><option>USD</option></select></label><label>Last four digits<input name="account_last4" inputMode="numeric" maxLength="4" /></label><label>Opening balance<input name="opening_balance" type="number" step="0.01" placeholder="Unknown" /></label><button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save account'}</button></form>{problem && <p role="alert" className="ve-form-error">{problem}</p>}</div></section> : null}
      {!readable ? <Message>{accessMessage(access, '', COPY.bankAccountsBlocked)}</Message> : (
        rows.length ? (
          <>
          <div className="ve-account-analysis" aria-label="Fund account performance">
            {['ZMW', 'USD'].map((currency) => {
              const ranked = accountLeaders(performance, currency)
              if (!ranked.cash) return null
              return <section key={currency} className="card"><div className="card-head"><h2>{currency} account leaders · {period.label}</h2></div><div className="card-body ve-leader-grid">
                {[["Most active", ranked.active, 'activity'], ["Most income", ranked.income, 'income'], ["Most expenses", ranked.expenses, 'expenses'], ["Most cash", ranked.cash, 'balance']].map(([title, account, field]) => <div key={title}><span className="stat-desc">{title}</span><strong>{account?.name || '—'}</strong><span className="num">{account ? field === 'activity' ? `${account.activity} transactions` : currency === 'USD' ? formatMoney(account[field], currency) : formatK(account[field]) : '—'}</span></div>)}
              </div></section>
            })}
          </div>
          <section className="card">
            <div className="card-body">
              <ul className="record-cards">
                {rows.map((account) => (
                  <li key={account.id} className="ve-account">
                    <div>
                      <strong>{account.name}</strong>
                      {account.last4 ? <p>···· {account.last4}</p> : null}
                    </div>
                    <span className="num">{moneyLabel(account)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section></>
        ) : <Message>{COPY.paymentAccountsEmpty}</Message>
      )}
    </>
  )
}

function Funds({ model }) {
  const [view, setView] = useState('Calendar')
  const period = useReportingPeriod(model.today)
  const ordersReadable = model.access.orders === 'ok' || model.access.orders === 'empty'
  const expensesReadable = model.access.expenses === 'ok' || model.access.expenses === 'empty'
  const bankReadable = model.access.bankTransactions === 'ok' || model.access.bankTransactions === 'empty'
  const bankAccounts = new Map(model.bankAccounts.map((account) => [account.id, account]))
  const bankMovements = bankReadable ? model.bankTransactions.map((row) => ({ id: `bank-${row.id}`, date: row.date, description: row.description || row.reference || 'Bank transaction', direction: row.amount >= 0 ? 'in' : 'out', amount: Math.abs(row.amount), currency: bankAccounts.get(row.accountId)?.currency || 'ZMW', source: 'Bank', familyAccountId: row.familyAccountId, slot: row.slot, fxRate: row.fxRate, fxSource: row.fxSource, fxEvidence: row.fxEvidence, fxQuotedAt: row.fxQuotedAt })) : []
  const movements = [...fundMovements(ordersReadable ? model.income : [], expensesReadable ? model.expenses : []).map((row) => ({ ...row, source: row.direction === 'in' ? 'Order' : 'Expense' })), ...bankMovements]
  const groups = fundsGrouped(fundsInPeriod(movements, period))
  const allRows = groups.flatMap((month) => month.dates.flatMap((day) => day.rows))
  return (
    <>
      <h2 className="sr-only">Funds</h2>
      {!ordersReadable && <Message>{accessMessage(model.access.orders, '', COPY.ordersBlocked)}</Message>}
      {!expensesReadable && <Message>{accessMessage(model.access.expenses, '', COPY.expensesBlocked)}</Message>}
      {!bankReadable && <Message>{accessMessage(model.access.bankTransactions, '', COPY.bankTxnsBlocked)}</Message>}
      <div className="ve-toolbar" role="group" aria-label="Funds view">
        {['Table', 'Calendar'].map((option) => <button key={option} type="button" className={`btn ${view === option ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={view === option} onClick={() => setView(option)}>{option}</button>)}
      </div>
      {view === 'Table' && allRows.length ? <Panel title="Transactions"><DataTable rows={allRows} empty={COPY.fundsPeriodEmpty} columns={[
        { key: 'date', label: 'Date', cell: (row) => paymentDate(row.date) },
        { key: 'description', label: 'Details', cell: (row) => row.description },
        { key: 'source', label: 'Source', cell: (row) => row.source },
        { key: 'direction', label: 'Flow', cell: (row) => row.direction === 'in' ? 'Income' : 'Expense' },
        { key: 'family', label: 'Family / slot', cell: (row) => transactionAssociation(row, model.accounts) },
        { key: 'fx', label: 'FX quote', cell: (row) => row.fxSource ? `${row.fxSource} · ${formatRate(row.fxRate)} · ${row.fxQuotedAt || ''} · ${row.fxEvidence || ''}` : '—' },
        { key: 'amount', label: 'Amount', className: 'num', cell: (row) => row.currency === 'USD' ? formatMoney((row.direction === 'in' ? 1 : -1) * row.amount, 'USD') : formatK((row.direction === 'in' ? 1 : -1) * row.amount) },
      ]} /></Panel> : null}
      {view === 'Calendar' && groups.length ? groups.map((month) => (
        <section key={month.month} className="ve-month" aria-label={month.label}>
          <h3>{month.label}</h3>
          {month.dates.map((day) => (
            <div key={day.date} className="ve-day">
              <h4>{paymentDate(day.date)}</h4>
              {day.rows.map((row) => (
                <div key={row.id} className="ve-move">
                  <div><strong>{row.description}</strong><p className="stat-desc">{row.source} · {transactionAssociation(row, model.accounts)}</p>{row.fxSource && <p className="stat-desc">{row.fxSource} · {formatRate(row.fxRate)} · {row.fxEvidence}</p>}</div>
                  <span className={row.direction === 'in' ? 'num ve-in' : 'num'}>{row.currency === 'USD' ? formatMoney((row.direction === 'in' ? 1 : -1) * row.amount, 'USD') : row.direction === 'in' ? `+${formatK(row.amount)}` : formatK(-row.amount)}</span>
                </div>
              ))}
            </div>
          ))}
        </section>
      )) : !groups.length && (ordersReadable || expensesReadable || bankReadable) && <Message>{COPY.fundsPeriodEmpty}</Message>}
    </>
  )
}

function Budget({ model }) {
  const [category, setCategory] = useState('')
  const week = subscriptionsThisWeek(model.accounts, model.products, model.budget, model.today)
  const blocked = accessMessage(model.access.familyAccounts, '', COPY.familyBlocked)
  const month = model.budget.actual.latest?.month || model.today.slice(0, 7)
  const categories = [...new Set(['ve_provider_subscription', 'bank_charges', ...model.bankTransactions.map((row) => row.category)].filter(Boolean))]
  const comparisons = categories.map((key) => {
    const planned = key === 've_provider_subscription' && model.budget.projection != null
      ? Math.max(model.budget.projection - model.budget.charges.average, 0)
      : key === 'bank_charges' ? model.budget.charges.average : null
    const actual = model.bankTransactions.filter((row) => row.category === key && row.date.startsWith(month) && row.amount < 0).reduce((sum, row) => sum - row.amount, 0)
    return { key, planned, actual }
  }).filter((row) => !category || row.key === category)
  return (
    <>
      <h2 className="sr-only">Budgets</h2>
      {blocked ? <Message>{blocked}</Message> : !week.lines.length ? <Message>{COPY.subscriptionsEmpty}</Message> : (
        <section className="card">
          <div className="card-head"><h2>This week</h2></div>
          <div className="card-body">
            <ul className="record-cards">
              {week.lines.map((line) => (
                <li key={line.id} className="ve-account">
                  <div>
                    <strong>{line.plan}</strong>
                    <p>{line.owner} · {paymentDate(line.dueDate)}</p>
                  </div>
                  <span className="num">{line.amount == null ? '—' : formatK(line.amount)}</span>
                </li>
              ))}
            </ul>
            <p className="ve-total"><span>Total expected spend</span><span className="num">{week.total == null ? '—' : formatK(week.total)}</span></p>
          </div>
        </section>
      )}
      <section className="card ve-budget-comparison">
        <div className="card-head"><h2>Budget compared with spending · {month}</h2></div>
        <div className="card-body">
          <p className="stat-desc">Planned values use VE’s current provider cost projection and average bank charges. Actual values use recorded bank debits. Categories without a stored budget show actual spending only.</p>
          <label className="ve-filter">Category <select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((key) => <option key={key} value={key}>{categoryLabel(key)}</option>)}</select></label>
          {model.access.bankTransactions !== 'ok' && model.access.bankTransactions !== 'empty' ? <Message>{COPY.bankTxnsBlocked}</Message> : comparisons.length ? <div className="ve-budget-rows">
            {comparisons.map((row) => { const max = Math.max(row.planned || 0, row.actual, 1); return <div key={row.key} className="ve-budget-row"><strong>{categoryLabel(row.key)}</strong><span className="stat-desc">Projected {row.planned == null ? 'Not available' : formatK(row.planned)} · Actual {formatK(row.actual)}</span><div className="ve-budget-bars"><span style={{ width: `${(row.planned || 0) / max * 100}%` }} aria-label="Projected" /><span style={{ width: `${row.actual / max * 100}%` }} aria-label="Actual" /></div></div> })}
          </div> : <Message>No bank transaction categories were returned.</Message>}
        </div>
      </section>
    </>
  )
}

function Marketing({ model }) {
  const ltv = model.access.orders === 'ok' ? observedRevenueLtv(model.income) : null
  const cac = model.access.marketingSpend === 'ok' ? model.acquisition.value : null
  const status = ltvCacStatus(ltv, cac)
  return <>
    <section className="card ve-marketing-health"><div className="card-head"><h2>Customer value and acquisition</h2></div><div className="card-body">
      <div className="ve-leader-grid"><div><span className="stat-desc">Observed revenue per paying customer</span><strong>{ltv == null ? '—' : formatK(ltv)}</strong></div><div><span className="stat-desc">Customer acquisition cost</span><strong>{cac == null ? '—' : formatK(cac)}</strong></div><div><span className="stat-desc">LTV target · at least 3 × CAC</span><strong>{status === 'meets-target' ? 'Meets target' : status === 'below-target' ? 'Below target' : 'Insufficient data'}</strong></div></div>
      <p className="stat-desc">Revenue value uses recorded customer payments. CAC uses recorded marketing spend and conversions; campaign attribution is not yet linked to individual customers.</p>
    </div></section>
    <StandardMarketing model={glanceFromVe(model)} />
  </>
}

export default function VeWorkspace({ token = '', model = null, today, loadWorkspace }) {
  const clock = today || todayIso()
  const [remote, setRemote] = useState(null)
  const [remoteToken, setRemoteToken] = useState('')
  const [failureToken, setFailureToken] = useState('')
  const refresh = useCallback(async () => {
    if (!token || model != null) return
    const run = loadWorkspace || ((accessToken) => fetchVeWorkspace({ token: accessToken, today: clock, env: import.meta.env }))
    const next = await run(token)
    setRemote(next); setRemoteToken(token); setFailureToken('')
  }, [token, model, loadWorkspace, clock])
  useEffect(() => {
    if (model != null || !token) return undefined
    let cancelled = false
    const run = loadWorkspace || ((accessToken) => fetchVeWorkspace({ token: accessToken, today: clock, env: import.meta.env }))
    run(token).then((next) => {
      if (!cancelled) { setRemote(next); setRemoteToken(token) }
    }).catch(() => { if (!cancelled) setFailureToken(token) })
    return () => { cancelled = true }
  }, [model, token, clock, loadWorkspace])
  const loaded = token && remoteToken === token ? remote : null
  const failed = Boolean(token) && failureToken === token && !loaded
  const view = model || loaded || (failed ? buildWorkspace(emptySources('error'), clock) : (!token ? buildWorkspace(emptySources('signed-out'), clock) : null))
  if (!view) return <VeFormat><div className="wrap biz ve-pages"><p className="empty" role="status">{COPY.loading}</p><PageFooter /></div></VeFormat>
  return <VeFormat><VePages view={view} token={token} onCreated={refresh} /></VeFormat>
}

function VePages({ view, token, onCreated }) {
  const [tab, setTab] = useState(0)
  const [addOpen, setAddOpen] = useState(false)
  const actions = { 1: 'Add customer', 2: 'Add family account', 3: 'Add transaction', 4: 'Add fund account', 5: 'Add budget', 6: 'Add planned post' }
  const closeAdd = () => setAddOpen(false)
  return (
    <div className="wrap biz ve-pages">
      <SlideTabs label="VE sections" tabs={['Overview', 'Customers', 'Family Accounts', 'Funds', 'Fund Accounts', { label: 'Budgets', icon: 'calculator' }, 'Marketing']} index={tab} onIndex={(next) => { setTab(next); closeAdd() }} action={token && actions[tab] ? <button type="button" className="btn btn-primary" onClick={() => setAddOpen((value) => !value)}>{addOpen ? 'Cancel' : actions[tab]}</button> : null}>
        <div><Overview model={view} /></div>
        <div><AddCustomer token={token} model={view} onCreated={onCreated} open={tab === 1 && addOpen} onClose={closeAdd} /><Customers model={view} /></div>
        <div><AddFamilyAccount token={token} model={view} onCreated={onCreated} open={tab === 2 && addOpen} onClose={closeAdd} /><FamilyAccounts model={view} /></div>
        <div><AddFundTransaction token={token} model={view} onCreated={onCreated} open={tab === 3 && addOpen} onClose={closeAdd} /><Funds model={view} /></div>
        <div><Accounts model={view} token={token} onCreated={onCreated} open={tab === 4 && addOpen} onClose={closeAdd} /></div>
        <div><CategoryBudgets token={token} model={view} onCreated={onCreated} open={tab === 5 && addOpen} onClose={closeAdd} /><Budget model={view} /></div>
        <div><PlannedPosts token={token} model={view} onCreated={onCreated} open={tab === 6 && addOpen} onClose={closeAdd} /><Marketing model={view} /></div>
      </SlideTabs>
      <PageFooter />
    </div>
  )
}
