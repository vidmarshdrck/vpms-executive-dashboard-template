import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { validReconciliation, validSupplement } from './veEvidence.js'
import SlideTabs from './SlideTabs.jsx'
import { readTabIndex, saveTabIndex } from './tabLocation.js'
import { PageFooter } from './Donut.jsx'
import { VeFormat } from './veFormat.js'
import { ColumnLabel, NavIcon } from './icons.jsx'
import { accountClosingBalance, categoryLabel, closingBalances, formatMoney as bankFormatMoney, formatRate, typicalPlanPrice } from './bankBudget.js'
import { StandardMarketing, StandardOverview } from './businessPanels.jsx'
import { glanceFromVe } from './businessSources.js'
import { useReportingPeriod } from './TimeframePopover.jsx'
import { monthsInPeriod, periodBounds } from './reportingPeriod.js'
import { monthLabel } from './fundsMonth.js'
import { monthlyPaymentAllocations } from './veCalendarAllocations.js'
import { availableFamilySlots, sameProductDestinations } from './veFamilyMembership.js'
import { familyDisplayId } from './veFamilyIds.js'
import { customerPaymentRows } from './veCustomerLedger.js'
import { fundProduct, matchedFundAccount } from './veFundProduct.js'
import { accountDailyRows, accountInsight, familySummary, fundSummary } from './vePageSummaries.js'
import { VE_FAMILY_GOAL, VE_MONTHLY_PROFIT_GOAL, veGoalPlan } from './veGoals.js'
import { accountPerformance, ltvCacStatus, observedRevenueLtv, transactionAssociation } from './veDashboardMetrics.js'
import { AddCustomer, AddFamilyAccount, AddFundTransaction, CategoryBudgets, CompleteLead, FundTransactionFields, PaymentFamilyFields, PlannedPosts, TransactionPicker } from './VeActionForms.jsx'
import { dueLabel, recentUnclaimedExpense } from './vePreviewRules.js'
import { plannedExpenseDays } from './veForecast.js'
import { toLocalInput } from './veLocalTime.js'
import VeDialog from './VeDialog.jsx'
import { moveFamilyMember, saveProduct, updateCustomerContact, updateCustomerDueDate, updateCustomerProducts, updateCustomerStatus, updateCustomerWhatsApp, updateFamilyPaid, updateFamilyActivity, updateFamilyAccount, updateFamilyWhatsApp, updateProductActive, updateFundTransaction, updateSourceTransaction } from './veOperations.js'
import { COPY, activeCustomerCount, buildWorkspace, createVeClient, customerResultMessage, customersDue, emptySources, fetchVeWorkspace, filterCustomers, formatK, fundMovements, fundsGrouped, fundsInPeriod, paymentAccounts, subscriptionsThisWeek, todayIso, whatsappHref } from './veData.js'
import './veWorkspace.css'

function Panel({ title, children, note, action }) {
  return (
    <section className="card" style={{ marginBottom: 16 }}>
      {title && <div className="card-head ve-panel-head"><h2>{title}</h2>{action}</div>}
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
  const tone = /inactive|disabled|disconnected/.test(key) ? 'amber' : /active|connected|paid/.test(key) ? 'green' : 'na'
  return <span className={`chip ${tone}`}>{value}</span>
}

function PaidMark({ value }) {
  if (/^unpaid$/i.test(String(value || '').trim())) return <StatusChip value={value} />
  return <StatusMark value={value} />
}

function StatusChip({ value }) {
  const key = String(value || '').toLowerCase()
  const tone = /overdue|at risk/.test(key) ? 'red' : /unpaid|inactive|disabled|disconnected|watch|review balance/.test(key) ? 'amber' : /active|connected|paid|published|scheduled|stable/.test(key) ? 'green' : 'na'
  return <span className={`chip ${tone}`}>{value}</span>
}

function DataTable({ columns, rows, empty, onRow, onDoubleClick, rowClass }) {
  const [visibleCount, setVisibleCount] = useState(100)
  const visibleRows = rows.slice(0, visibleCount)
  return (
    <><div className="tbl-scroll">
      <table className="data">
        <thead><tr>{columns.map((column) => <th key={column.key} className={column.className}>{column.label}</th>)}</tr></thead>
        <tbody>
          {rows.length ? visibleRows.map((row) => (
            <tr
              key={row.id}
              className={[onRow || onDoubleClick ? 'is-clickable' : '', rowClass?.(row) || ''].filter(Boolean).join(' ') || undefined}
              tabIndex={onRow || onDoubleClick ? 0 : undefined}
              onClick={onRow ? () => onRow(row) : undefined}
              onDoubleClick={onDoubleClick ? () => onDoubleClick(row) : undefined}
              onKeyDown={onRow || onDoubleClick ? (event) => { if (event.key === 'Enter') (onRow || onDoubleClick)(row) } : undefined}
            >{columns.map((column) => <td key={column.key} className={column.className}>{column.cell(row)}</td>)}</tr>
          )) : <tr><td colSpan={columns.length}>{empty}</td></tr>}
        </tbody>
      </table>
    </div>{rows.length > visibleCount && <button type="button" className="btn btn-ghost ve-table-more" onClick={() => setVisibleCount((count) => count + 100)}>Show 100 more · {rows.length - visibleCount} remaining</button>}</>
  )
}

const PAYMENT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function displayMoney(amount, currency = 'ZMW') {
  if (currency === 'ZMW') return formatK(amount)
  const formatted = bankFormatMoney(amount, currency)
  return currency === 'USD' ? formatted.replace(/^USD /, '$') : formatted
}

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

function Highlight({ text: value, query }) {
  const text = String(value || '')
  const terms = String(query || '').split(',').map((part) => part.trim()).filter(Boolean).sort((a, b) => b.length - a.length)
  if (!terms.length) return text
  const matches = []
  let index = 0
  while (index < text.length) {
    const match = terms.find((term) => text.slice(index, index + term.length).toLowerCase() === term.toLowerCase())
    if (match) { matches.push(<mark key={index} className="ve-search-match">{text.slice(index, index + match.length)}</mark>); index += match.length }
    else { matches.push(text[index]); index += 1 }
  }
  return <>{matches}</>
}

function slotButton(row, onOpen) {
  const count = `${row.slotsTaken}/${row.slotsTotal}`
  return <button type="button" className="btn btn-ghost btn-sm slot-count" aria-haspopup="dialog" aria-label={`Slots for ${row.owner}, ${count}`} onClick={(event) => { event.stopPropagation(); onOpen(row) }}>{count}</button>
}

function accessMessage(access, empty, blocked) {
  if (access === 'blocked') return blocked
  if (access === 'error') return COPY.loadError
  if (access === 'signed-out') return COPY.signedOut
  if (access === 'unconfigured') return COPY.unconfigured
  if (access !== 'ok') return empty
  return ''
}

function MemberActions({ account, member, accounts, onMove }) {
  const [mode, setMode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sourceId, setSourceId] = useState(String(account.id))
  const [targetId, setTargetId] = useState('')
  const memberships = accounts.flatMap((item) => (item.members || []).filter((entry) => String(entry.cid) === String(member.cid)).map((entry) => ({ account: item, member: entry })))
  const source = memberships.find((item) => String(item.account.id) === sourceId) || { account, member }
  const destinations = sameProductDestinations(accounts, source.account, member.cid)
  const target = destinations.find((item) => String(item.id) === String(targetId))
  const run = async (destinationId, destinationSlot = null) => {
    setBusy(true); setError('')
    try { await onMove(source.account, source.member, destinationId, destinationSlot); setMode('') } catch (cause) { setError(cause.message) } finally { setBusy(false) }
  }
  return <div className="ve-member-actions">
    <div className="ve-member-action-buttons">
      <button type="button" className="ve-member-icon" disabled={busy} aria-label={`Transfer ${member.name} to another ${account.plan} family`} title="Transfer to another family" aria-expanded={mode === 'transfer'} onClick={() => { setError(''); setMode(mode === 'transfer' ? '' : 'transfer') }}><NavIcon name="transfer" /></button>
      <button type="button" className="ve-member-icon ve-remove-member" disabled={busy} aria-label={`Remove ${member.name} from family ${familyDisplayId(account.id)}`} title="Remove from this family" aria-expanded={mode === 'remove'} onClick={() => { setError(''); setMode(mode === 'remove' ? '' : 'remove') }}><NavIcon name="trash" /></button>
    </div>
    {mode === 'transfer' && <div className="ve-member-action-panel" role="group" aria-label={`Transfer ${member.name} to another family`}>
      {memberships.length > 1 && <select aria-label={`Choose ${member.name}'s product to transfer`} value={sourceId} onChange={(event) => { setSourceId(event.target.value); setTargetId('') }}>{memberships.map((item) => <option key={item.account.id} value={item.account.id}>{item.account.plan} · {familyDisplayId(item.account.id)}</option>)}</select>}
      {destinations.length ? <><label htmlFor={`transfer-${account.id}-${member.slot}`}>Choose a {source.account.plan} family</label><select id={`transfer-${account.id}-${member.slot}`} disabled={busy} value={targetId} onChange={(event) => setTargetId(event.target.value)}><option value="">Select family account</option>{destinations.map((item) => <option key={item.id} value={item.id}>{familyDisplayId(item.id)} · {item.owner}</option>)}</select>{target && <select aria-label={`Available slots in ${familyDisplayId(target.id)}`} disabled={busy} defaultValue="" onChange={(event) => { if (event.target.value) run(target.id, Number(event.target.value)) }}><option value="">Choose destination slot</option>{availableFamilySlots(target).map((slot) => <option key={slot} value={slot}>Slot {slot}</option>)}</select>}</> : <span>No other {source.account.plan} family has a free slot.</span>}
    </div>}
    {mode === 'remove' && <div className="ve-member-action-panel" role="group" aria-label={`Confirm removal of ${member.name}`}><span>Remove {member.name} from {familyDisplayId(account.id)} only? Their other subscriptions and profile stay.</span><div className="ve-member-confirm"><button type="button" disabled={busy} onClick={() => setMode('')}>Cancel</button><button type="button" className="ve-member-confirm-remove" disabled={busy} onClick={() => run('')}>Remove</button></div></div>}
    {error && <span className="ve-inline-error" role="alert">{error}</span>}
  </div>
}

export function FamilyModal({ account, onClose, highlightCustomerId = '', accounts = [], onMove }) {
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
    <div className="vh-modal ve-family-modal">
      <button type="button" className="vh-modal-backdrop" aria-label="Close family members" onClick={onClose} />
      <section ref={panelRef} className="card vh-modal-panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="card-head">
          <div>
            <h2 id={titleId} className="family-modal-title">{account.plan}</h2>
            <p className="family-modal-sub">Family ID {familyDisplayId(account.id)} · Owner {account.owner} · {taken} of {total} slots</p>
          </div>
        </div>
        <div className="card-body">
          {account.members.length ? (
            <>
              <p className="stat-desc ve-family-discount-note">A combo of two products paid together for at least two months gets one K 20.00 discount, regardless of the number of months.</p>
              {onMove && <p className="stat-desc ve-family-discount-note">Use the arrows to transfer a member to another {account.plan} family, or the bin to remove this slot.</p>}
              <div className="member-table tbl-scroll">
                <table className="data">
                  <thead><tr><th>Name</th><th>Slot</th><th>Due date</th><th>Product paid</th><th>Months paid</th><th className="num">Discount</th><th className="num">LTV</th>{onMove && <th>Manage slot</th>}</tr></thead>
                  <tbody>
                    {account.members.map((member) => (
                      <tr key={`${member.cid}-${member.slot}`} className={member.cid === highlightCustomerId ? 've-highlight-member' : ''}>
                        <td>{member.name}</td>
                        <td>{member.slot}</td>
                        <td>{displayDate(member.dueDate || 'Not dated')}</td>
                        <td>{member.paidProducts?.length ? member.paidProducts.join(' + ') : 'No payment recorded'}</td>
                        <td>{member.monthsPaid ? `${member.monthsPaid} ${member.monthsPaid === 1 ? 'month' : 'months'}` : '—'}</td>
                        <td className="num">{member.comboDiscount ? formatK(member.comboDiscount) : '—'}</td>
                        <td className="num">{member.ltv == null ? '—' : formatK(member.ltv)}</td>
                        {onMove && <td><MemberActions account={account} member={member} accounts={accounts} onMove={onMove} /></td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="member-cards record-cards">
                {account.members.map((member) => (
                  <li key={`${member.cid}-${member.slot}`} className={`record-card${member.cid === highlightCustomerId ? ' ve-highlight-member' : ''}`}>
                    <div className="record-line">
                      <strong>{member.name}</strong>
                      <span>Slot {member.slot}</span>
                    </div>
                    <p className="record-meta">Due {displayDate(member.dueDate || 'Not dated')} · {member.paidProducts?.length ? member.paidProducts.join(' + ') : 'No payment recorded'}</p>
                    <p className="record-meta">LTV {member.ltv == null ? '—' : formatK(member.ltv)}</p>
                    <p className="record-meta">{member.monthsPaid ? `${member.monthsPaid} ${member.monthsPaid === 1 ? 'month' : 'months'} paid` : 'Months not recorded'} · {member.comboDiscount ? `Combo discount ${formatK(member.comboDiscount)}` : 'No discount'}</p>
                    {onMove && <MemberActions account={account} member={member} accounts={accounts} onMove={onMove} />}
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="empty">No one is connected.</p>}
          <div className="ve-action-submit"><button type="button" className="btn btn-ghost" data-family-close onClick={onClose}>Close</button></div>
        </div>
      </section>
    </div>
  )
  if (typeof document === 'undefined') return dialog
  return createPortal(dialog, document.querySelector('.vh-app') || document.body)
}

function AccountTable({ accounts, empty, onOpen, onEdit, onWhatsApp, token, onPaidRequest, onActivityChange, today, query = '' }) {
  if (!accounts.length) return <Message>{empty}</Message>
  const columns = [
    { key: 'id', label: <ColumnLabel icon="hash">Family ID</ColumnLabel>, cell: (row) => <Highlight text={familyDisplayId(row.id)} query={query} /> },
    { key: 'owner', label: <ColumnLabel icon="users">Account owner</ColumnLabel>, cell: (row) => <Highlight text={row.owner} query={query} /> },
    { key: 'email', label: <ColumnLabel icon="mail">Email</ColumnLabel>, cell: (row) => <Highlight text={row.email || '—'} query={query} /> },
    { key: 'ownerLtv', label: <ColumnLabel icon="bars">LTV</ColumnLabel>, className: 'num', cell: (row) => formatK(row.ownerLtv) },
    { key: 'plan', label: <ColumnLabel icon="package">Plan</ColumnLabel>, cell: (row) => <Highlight text={row.plan} query={query} /> },
    { key: 'status', className: 've-compact-status', label: <ColumnLabel icon="activity">Status</ColumnLabel>, cell: (row) => token ? <EditableStatus value={row.activity === 'Inactive' ? 'Disabled' : row.activity} options={['Active', 'Disabled']} label={`Activity for family ${row.id}`} onSave={(next) => onActivityChange(row, next === 'Disabled' ? 'Inactive' : next)} /> : <StatusMark value={row.activity === 'Inactive' ? 'Disabled' : row.activity} /> },
    { key: 'due', label: <ColumnLabel icon="calendar">Due date</ColumnLabel>, cell: (row) => token && dueLabel(row.dueDate, today) ? <button type="button" className="ve-cell-edit" onClick={(event) => { event.stopPropagation(); onPaidRequest(row) }}>{displayDate(row.dueDate)} <span className="chip ve-due-chip">{dueLabel(row.dueDate, today)}</span></button> : displayDate(row.dueDate) },
    { key: 'slots', label: <ColumnLabel icon="layers">Slots</ColumnLabel>, cell: (row) => slotButton(row, onOpen) },
    { key: 'paid', className: 've-compact-status', label: <ColumnLabel icon="receipt">Account paid</ColumnLabel>, cell: (row) => token ? <button type="button" className={`chip ve-paid-action ${row.paidStatus === 'Paid' ? 'green' : 'amber'}`} onClick={(event) => { event.stopPropagation(); onPaidRequest(row) }}>{row.paidStatus}</button> : <PaidMark value={row.paidStatus} /> },
    { key: 'whatsapp', label: <ColumnLabel icon="message">WhatsApp</ColumnLabel>, cell: (row) => (whatsappHref({ phone: row.phone, products: row.plan }) || row.whatsappLink) ? <a className="btn btn-primary btn-sm" href={whatsappHref({ phone: row.phone, products: row.plan }) || row.whatsappLink} target="_blank" rel="noopener noreferrer" onClick={(event) => event.stopPropagation()}>WhatsApp</a> : <button type="button" className="btn btn-ghost btn-sm" onClick={(event) => { event.stopPropagation(); onWhatsApp(row) }}>WhatsApp</button> },
  ]
  return (
    <>
      <div className="family-table"><DataTable rows={accounts} empty={empty} columns={columns} onRow={onEdit} /></div>
      <ul className="family-cards record-cards">
        {accounts.map((row) => (
          <li key={row.id} className="record-card account-card">
            <div className="record-line">
              <div className="record-title">
                <strong>{row.owner}</strong>
                {token ? <EditableStatus value={row.activity === 'Inactive' ? 'Disabled' : row.activity} options={['Active', 'Disabled']} label={`Activity for family ${row.id}`} onSave={(next) => onActivityChange(row, next === 'Disabled' ? 'Inactive' : next)} /> : <StatusMark value={row.activity === 'Inactive' ? 'Disabled' : row.activity} />}
                {token ? <button type="button" className={`chip ve-paid-action ${row.paidStatus === 'Paid' ? 'green' : 'amber'}`} onClick={() => onPaidRequest(row)}>{row.paidStatus}</button> : <PaidMark value={row.paidStatus} />}
              </div>
              {slotButton(row, onOpen)}
            </div>
            <p className="record-meta">Family ID {familyDisplayId(row.id)} · {row.plan} · {displayDate(row.dueDate)}</p>
            <p className="record-meta">LTV {formatK(row.ownerLtv)}</p>
            <p className="record-meta">{row.email || 'No email recorded'}</p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(row)}>Edit account</button>
            {(whatsappHref({ phone: row.phone, products: row.plan }) || row.whatsappLink) ? <a className="btn btn-primary btn-sm" href={whatsappHref({ phone: row.phone, products: row.plan }) || row.whatsappLink} target="_blank" rel="noopener noreferrer">WhatsApp</a> : <button type="button" className="btn btn-ghost btn-sm" onClick={() => onWhatsApp(row)}>WhatsApp</button>}
          </li>
        ))}
      </ul>
    </>
  )
}

function Tile({ label, value, quiet = false, detail = '' }) {
  return <section className="card"><div className="card-body"><div className={`stat-num${quiet ? ' is-quiet' : ''}`}>{value}</div><div className="stat-desc">{label}</div>{detail && <div className="ve-summary-detail">{detail}</div>}</div></section>
}

function Overview({ model }) {
  const period = useReportingPeriod(model.today)
  const familyReadable = model.access.familyAccounts === 'ok' || model.access.familyAccounts === 'empty'
  const customersReadable = model.access.customers === 'ok' || model.access.customers === 'empty'
  const canReadCash = ['ok', 'empty'].includes(model.access.bankAccounts) && ['ok', 'empty'].includes(model.access.bankTransactions)
  const balances = canReadCash ? closingBalances(model.bankAccounts, model.bankTransactions, period.end) : []
  const cash = (currency) => !canReadCash ? '—' : balances.some((line) => line.currency === currency) ? currency === 'USD' ? displayMoney(balances.find((line) => line.currency === currency).amount, 'USD') : formatK(balances.find((line) => line.currency === currency).amount) : '—'
  const bounds = periodBounds(period)
  const current = (rows) => rows.filter((row) => row.date >= bounds.start && row.date <= bounds.end).reduce((sum, row) => sum + (Number(row.amount) || 0), 0)
  const profit = model.overview.finance.profit != null ? formatK(current(model.financeRows?.incomeRows || model.income) - current(model.financeRows?.expenseRows || model.expenses)) : '—'
  const month = model.today.slice(0, 7)
  const monthProfit = model.overview.finance.profit != null ? (model.financeRows?.incomeRows || model.income).filter((row) => row.date.startsWith(month)).reduce((sum, row) => sum + row.amount, 0) - (model.financeRows?.expenseRows || model.expenses).filter((row) => row.date.startsWith(month)).reduce((sum, row) => sum + row.amount, 0) : null
  const goals = veGoalPlan(model.today, model.activeAccounts.length, monthProfit, activeCustomerCount(model.customers))
  return (
    <>
      <section className="ve-summary" aria-label="Summary">
        <Tile label="Active accounts" value={familyReadable ? model.activeAccounts.length : '—'} />
        <Tile label="Customers due" value={customersReadable ? customersDue(model.customers, period).length : '—'} />
        <Tile label="Active customers" value={customersReadable ? activeCustomerCount(model.customers) : '—'} />
        <Tile label="Profit generated" value={profit} />
      </section>
      <StandardOverview model={glanceFromVe(model)} veCash={{ zmw: cash('ZMW'), usd: cash('USD') }} />
      <Panel title="VE growth goals" note="Targets use a straight monthly path to 31 Dec 2027. Customer estimates use current occupancy and monthly profit per connected customer; they change as actual records improve.">
        <div className="ve-goal-cards"><div><span>Active family accounts</span><strong>{familyReadable ? `${model.activeAccounts.length} / ${VE_FAMILY_GOAL}` : '—'}</strong></div><div><span>Monthly profit</span><strong>{monthProfit == null ? '—' : `${formatK(monthProfit)} / K 30K`}</strong></div><div><span>Customers for K 30K at current observed rate</span><strong>{goals.customersNeeded ?? 'Insufficient data'}</strong></div></div>
        <DataTable rows={goals.rows} empty="Goal period has ended." columns={[{ key: 'month', label: 'Month', cell: (row) => paymentDate(`${row.month}-01`) }, { key: 'target', label: 'Family account target', cell: (row) => row.target }, { key: 'actual', label: 'Actual active accounts', cell: (row) => row.month === month ? model.activeAccounts.length : '—' }, { key: 'customers', label: 'Estimated customers at current occupancy', cell: (row) => row.estimatedCustomers ?? '—' }]} />
      </Panel>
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
  return <Panel title={title} note={`Owner activity as of ${displayDate(data.as_of)}. ${currentSupplement ? 'Finance evidence reviewed by actual Boaz; not payment verification by Nathan.' : 'Supplement absent or stale — current Boaz evidence not validated.'}`}>
    <p>{Object.values(data.confirmed_activity || {}).filter(value => value === 'Active').length} owner-confirmed active · {Object.values(data.confirmed_activity || {}).filter(value => value === 'Inactive').length} owner-confirmed inactive · {Object.keys(data.preserved_activity || {}).length} preserved without confirmation.</p>
    <p>{summary.expected_cycles ?? 'Unknown'} expected cycles · {summary.cycles_with_candidate_evidence ?? 'Unknown'} with candidate evidence · {summary.unreconciled_cycles ?? 'Unknown'} unreconciled.</p>
    <p><strong>Actual paid count: Unknown</strong> · Actual paid total: Unknown · Truly missing payments: Unknown.</p>
    <p className="stat-desc">Provisional due-date anniversaries through {displayDate(data.as_of)}, inclusive. Anchors remain unchanged. {continuity ? 'Original eleven continuously active from stored anchors: owner-confirmed. This is the owner assertion, not independently verified historical service or finance proof; display requires valid current supplemental evidence. New fids 6/9/18 have no confirmed historical continuity.' : 'Continuity confirmation absent or stale — historical service continuity is not established by this event.'} Activity does not prove monthly payment or debt. Candidates are unallocated retrieval aids, may recur across accounts, and must not be summed. No settled match verified is not evidence of no payment.</p>
    {currentSupplement ? <p>Review status: HOLD — Boaz supplement consumed; no new payment verifications. {evidence.groups_matching_exact_order_tid} exact-TID candidates, NOT verified payments; {evidence.groups_with_order_amount_match} amount-concordant, {evidence.exact_tid_groups_with_amount_mismatch} amount mismatches. {evidence.groups_with_current_product_slot} current links, {evidence.groups_with_current_active_product_slot} active; not historical allocations. Zero historically proven allocations. Incoming cash is not provider expense proof.</p> : <p>Review status: HOLD — Supplement absent or stale. Current candidate figures and CSV coverage are not validated.</p>}
    {currentSupplement && <p>Both MTN and Airtel CSV exports found and deduped; no duplicate PDF requirement blocks this nonfinancial UI. Coverage incomplete. Historical estimates unavailable; actual paid and missing totals unknown.</p>}
    {continuity && <p>fid6 annual, future anchor 15 Jan 2027; fid9 future anchor 5 Dec 2026; fid18 null anchor. No invented cycles.</p>}
    <div className="vh-actions" style={{ flexWrap: 'wrap', marginBottom: 16 }}>
      <label style={{ maxWidth: '100%' }}>Account<select style={{ maxWidth: '100%' }} aria-label="Reconciliation account" value={fid} onChange={event => setFid(event.target.value)}><option value="">All account anchors</option>{accounts.map(row => <option key={row.fid} value={String(row.fid)}> {familyDisplayId(row.fid)} · {row.product} · anchor {displayDate(row.due_date_unchanged || 'Unknown')}</option>)}</select></label>
      <label>Expected month<select aria-label="Reconciliation month" value={month} onChange={event => setMonth(event.target.value)}><option value="">All anniversary months</option>{[...new Set((data.cycles || []).map(row => row.expected_date.slice(0, 7)))].sort().map(value => <option key={value}>{paymentDate(`${value}-01`)}</option>)}</select></label>
    </div>
    <DataTable rows={cycles.map(row => ({ ...row, id: row.cycle_key }))} empty="No expected cycles in this selection; not a payment finding." columns={[
      { key: 'fid', label: 'FID / plan', cell: row => <>{familyDisplayId(row.fid)} · {accounts.find(account => account.fid === row.fid)?.product || 'Unknown'}</> },
      { key: 'anchor', label: 'Unchanged anchor', cell: row => displayDate(accounts.find(account => account.fid === row.fid)?.due_date_unchanged || 'Unknown') },
      { key: 'expected', label: 'Expected anniversary', cell: row => displayDate(row.expected_date) },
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
    <p className="stat-desc">Historical costs remain unavailable: {currentPayload && data.source_currency === 'USD owner-confirmed' ? 'USD confirmed' : 'Currency confirmation unavailable'}; per-account invoices, service periods, transaction-specific historical FNB conversion and fees are not established. Current public list prices and published fee tariffs are not historical account costs. No estimates posted as expenses. {currentSupplement ? 'Source: owner instruction 14 Nov 2026; actual Boaz original finance report plus boaz-supplement-report.json and validation 14 Nov 2026.' : 'Current Boaz supplement source not validated.'}</p>
  </Panel>
}

function FamilyAccounts({ model, token, onCreated, previewActions }) {
  const [account, setAccount] = useState(null)
  const [editing, setEditing] = useState(null)
  const [contact, setContact] = useState(null)
  const [formError, setFormError] = useState('')
  const [query, setQuery] = useState('')
  const [activity, setActivity] = useState('All')
  const [editingPlan, setEditingPlan] = useState(null)
  const [planError, setPlanError] = useState('')
  const [paidAccount, setPaidAccount] = useState(null)
  const [paidReference, setPaidReference] = useState('')
  const [paidError, setPaidError] = useState('')
  const changePlanStatus = async (row, next) => {
    if (previewActions) await previewActions.productActive(row.id, next === 'Active')
    else await updateProductActive(token, row.id, next === 'Active')
    await onCreated()
  }
  const closeAccount = useCallback(() => setAccount(null), [])
  const message = accessMessage(model.access.familyAccounts, COPY.familyEmpty, COPY.familyBlocked)
  const plansMessage = accessMessage(model.access.products, COPY.plansEmpty, COPY.plansEmpty)
  const summary = familySummary(model.accounts)
  const rows = [...model.accounts].filter((row) => {
    const matchesActivity = activity === 'All' || row.activity === activity || row.paidStatus === activity
    const text = [row.owner, row.plan, familyDisplayId(row.id), row.names].join(' ').toLowerCase()
    return matchesActivity && text.includes(query.trim().toLowerCase())
  }).sort((a, b) => Number(b.id) - Number(a.id))
  return (
    <div className="family-accounts">
      <h2 className="sr-only">Family accounts</h2>
      {!message && <section className="ve-summary ve-family-summary" aria-label="Family account summary"><Tile label="Family accounts" value={summary.total} /><Tile label="Total LTV" value={summary.ltv == null ? '—' : formatK(summary.ltv)} /><Tile label="Active" value={summary.active} /><Tile label="Disabled" value={summary.disabled} /><Tile label="Paid" value={summary.paid} /><Tile label="Due / unpaid" value={summary.unpaid} /></section>}
      <FamilyModal account={account} accounts={model.accounts} onClose={closeAccount} onMove={token ? async (source, member, targetId, targetSlot) => { if (previewActions) await previewActions.familyMember(source.id, member.slot, member.cid, targetId, targetSlot); else await moveFamilyMember(token, source.id, member.slot, member.cid, targetId, targetSlot); await onCreated(); closeAccount() } : undefined} />
      <VeDialog title={`Edit family account · ${familyDisplayId(editing?.id)}`} description="Update this product's family account. Each product has its own family ID, even when several products share an owner." open={Boolean(editing)} onClose={() => setEditing(null)}><form className="ve-action-form" onSubmit={async (event) => { event.preventDefault(); setFormError(''); const values = Object.fromEntries(new FormData(event.currentTarget)); try { if (previewActions) await previewActions.familyDetails(editing.id, values); else await updateFamilyAccount(token, editing.id, values); await onCreated(); setEditing(null) } catch (cause) { setFormError(cause.message) } }}><input name="aaid" type="hidden" value={editing?.agentId || ''} readOnly /><label>Account owner<input name="owner_name" defaultValue={editing?.owner || ''} required /></label><label>Email<input name="email" type="email" defaultValue={editing?.email || ''} /></label><label>Phone<input name="owner_phone" type="tel" defaultValue={editing?.phone || ''} /></label><label>Product<select name="product" defaultValue={editing?.plan || ''}>{model.products.map((item) => <option key={item.id}>{item.name}</option>)}</select></label><label>Due date<input name="due_date" type="date" defaultValue={editing?.dueDate === 'Not dated' ? '' : editing?.dueDate || ''} /></label><label>Slots<input name="slots_total" type="number" min="1" max="5" defaultValue={editing?.slotsTotal || 5} /></label><div className="ve-action-submit"><button className="btn btn-ghost" type="button" onClick={() => setEditing(null)}>Cancel</button><button className="btn btn-primary" type="submit">Save changes</button></div></form>{formError && <p className="ve-form-error" role="alert">{formError}</p>}</VeDialog>
      <VeDialog title={`Account payment · ${paidAccount ? familyDisplayId(paidAccount.id) : ''}`} description={paidAccount ? `${paidAccount.owner} · ${paidAccount.plan}` : ''} open={Boolean(paidAccount)} onClose={() => setPaidAccount(null)}><form className="ve-action-form" onSubmit={async (event) => { event.preventDefault(); setPaidError(''); try { if (paidAccount.paidStatus === 'Paid') { if (previewActions) await previewActions.familyPaid(paidAccount.id, 'Unpaid'); else await updateFamilyPaid(token, paidAccount.id, 'Unpaid') } else { const matches = recentUnclaimedExpense(model.bankTransactions, model.accounts, model.today).filter((row) => row.reference.toLowerCase() === paidReference.trim().toLowerCase()); if (matches.length !== 1) throw new Error('Choose one recent unclaimed expense transaction.'); const transaction = matches[0]; if (String(transaction.familyAccountId || '') !== paidAccount.id && String(transaction.category).toLowerCase() !== paidAccount.plan.toLowerCase()) throw new Error('This expense does not match the family account or plan.'); if (previewActions) await previewActions.familyPaid(paidAccount.id, 'Paid', transaction.id); else await updateFamilyPaid(token, paidAccount.id, 'Paid') } await onCreated(); setPaidAccount(null) } catch (cause) { setPaidError(cause.message) } }}><p className="ve-action-note ve-action-wide">{paidAccount?.owner} · {paidAccount?.plan}</p>{paidAccount?.paidStatus !== 'Paid' && <label className="ve-action-wide">Expense transaction ID<TransactionPicker model={model} kind="expense" value={paidReference} onChange={setPaidReference} /></label>}<div className="ve-action-submit"><button type="button" className="btn btn-ghost" onClick={() => setPaidAccount(null)}>Cancel</button><button type="submit" className="btn btn-primary">{paidAccount?.paidStatus === 'Paid' ? 'Confirm unpaid' : 'Verify and mark paid'}</button></div></form>{paidError && <p className="ve-form-error" role="alert">{paidError}</p>}</VeDialog>
      <WhatsAppDialog row={contact} kind="family" onClose={() => setContact(null)} onSave={async (link, phone) => { if (previewActions) await previewActions.familyWhatsApp(contact.id, link, phone); else await updateFamilyWhatsApp(token, contact.id, link, phone); await onCreated() }} />
      <VeDialog title={editingPlan?.id ? `Edit plan · ${editingPlan.name}` : 'Add plan'} description="Set the monthly price and minimum months. A new plan starts disabled unless you link an expense transaction. Tap its status in the table to activate or disable it later." open={Boolean(editingPlan)} onClose={() => setEditingPlan(null)}><form className="ve-action-form" onSubmit={async (event) => { event.preventDefault(); setPlanError(''); const values = Object.fromEntries(new FormData(event.currentTarget)); try { if (previewActions) await previewActions.productSave(values, editingPlan.id); else await saveProduct(token, values, editingPlan.id); await onCreated(); setEditingPlan(null) } catch (cause) { setPlanError(cause.message) } }}><label>Plan name<input name="name" defaultValue={editingPlan?.name || ''} required placeholder="e.g. Prime Video" /></label><label>Category<select name="category" defaultValue={editingPlan?.category || 'Streaming'} required>{[...new Set(['Streaming', 'Music', 'Education', 'APIs', 'Software', 'Gaming', 'Other', ...model.products.map((item) => item.category)].filter(Boolean))].map((category) => <option key={category} value={category}>{category}</option>)}</select></label><label>Price per month · ZMW<input name="price_zmw" type="number" min="0.01" step="0.01" defaultValue={editingPlan?.price ?? ''} required /></label><label>Provider USD per month<input name="provider_cost_usd" type="number" min="0" step="0.01" defaultValue={editingPlan?.providerCostUsd ?? ''} placeholder="From your provider invoice" /></label><label>Minimum months<input name="default_months" type="number" min="2" max="36" step="1" defaultValue={editingPlan?.months || 2} required /></label><label>Slots per account<input name="slots_per_account" type="number" min="1" max="5" defaultValue={editingPlan?.slots || 5} required /></label><label className="ve-action-wide">Expense transaction ID from Funds<input name="activation_transaction_id" list="ve-plan-expense-ids" defaultValue={editingPlan?.activationTransactionId || ''} placeholder="Optional · leave blank to start disabled" /><datalist id="ve-plan-expense-ids">{model.bankTransactions.filter((row) => Number(row.amount) < 0 && row.reference).map((row) => <option key={row.id} value={row.reference}>{row.reference} · {row.category}</option>)}</datalist></label><div className="ve-action-submit"><button className="btn btn-ghost" type="button" onClick={() => setEditingPlan(null)}>Cancel</button><button className="btn btn-primary" type="submit">Save plan</button></div></form>{planError && <p className="ve-form-error" role="alert">{planError}</p>}</VeDialog>
      {message ? <Message>{message}</Message> : (
        <Panel>
          <div className="ve-customer-controls">
            <SearchField id="ve-family-search" label="Search family accounts" placeholder="Search owner, plan or member" value={query} onChange={setQuery} />
            <label className="ve-filter"><span className="sr-only">Status</span><select aria-label="Filter family accounts by status" value={activity} onChange={(event) => setActivity(event.target.value)}><option>All</option><option>Active</option><option value="Inactive">Disabled</option><option>Paid</option><option>Unpaid</option></select></label>
          </div>
          <AccountTable accounts={rows} query={query} empty={query || activity !== 'All' ? 'No family accounts match these filters.' : COPY.familyEmpty} onOpen={setAccount} onEdit={setEditing} onWhatsApp={setContact} token={token} onPaidRequest={(row) => { setPaidAccount(row); setPaidReference(''); setPaidError('') }} today={model.today} onActivityChange={async (row, next) => { if (previewActions) await previewActions.familyActivity(row.id, next); else await updateFamilyActivity(token, row.id, next); await onCreated() }} />
        </Panel>
      )}
      <Panel title="Plans">
        {token && <div className="ve-plan-actions"><p className="stat-desc">Add products here, or open a plan to edit and disable it.</p><button type="button" className="btn btn-primary" onClick={() => { setPlanError(''); setEditingPlan({}) }}>+ Add plan</button></div>}
        {plansMessage || !model.products.length ? <Message>{plansMessage || COPY.plansEmpty}</Message> : (
          <>
            <div className="family-table">
              <DataTable
                rows={model.products}
                empty={COPY.plansEmpty}
                onRow={token ? (row) => { setPlanError(''); setEditingPlan(row) } : undefined}
                columns={[
                  { key: 'activeAccounts', className: 'num', label: 'Active accounts', cell: (row) => model.accounts.filter((account) => account.activity === 'Active' && account.plan === row.name).length },
                  { key: 'name', label: 'Plan', cell: (row) => row.name },
                  { key: 'category', label: 'Category', cell: (row) => sentenceCase(row.category) },
                  { key: 'slots', label: 'Slots', cell: (row) => row.slots ?? '—' },
                  { key: 'usdPrice', className: 'num', label: 'Provider USD / month', cell: (row) => { const price = typicalPlanPrice(model.bankTransactions, row.name); return row.providerCostUsd != null ? displayMoney(row.providerCostUsd, 'USD') : price.currency === 'USD' && price.price != null ? displayMoney(price.price, 'USD') : '—' } },
                  { key: 'price', className: 'num', label: 'Price / month', cell: (row) => (row.price == null ? 'Not recorded' : formatK(row.price)) },
                  { key: 'months', className: 'num', label: 'Minimum 2 months', cell: (row) => row.price == null ? 'Not recorded' : formatK(row.price * 2) },
                  { key: 'threeMonths', className: 'num', label: 'Price / 3 months', cell: (row) => row.price == null ? 'Not recorded' : formatK(row.price * 3) },
                  { key: 'status', label: 'Status', cell: (row) => token ? <EditableStatus value={row.active ? 'Active' : 'Disabled'} options={['Active', 'Disabled']} label={`Status for ${row.name}`} onSave={(next) => changePlanStatus(row, next)} singleClick /> : <StatusChip value={row.active ? 'Active' : 'Disabled'} /> },
                ]}
              />
            </div>
            <ul className="family-cards record-cards">
              {model.products.map((row) => (
                <li key={row.id} className="record-card">
                  <div className="record-line">
                    <strong>{row.name}</strong>
                    <span className="num">{row.price == null ? 'Not recorded' : `${formatK(row.price)} / month`}</span>
                  </div>
                  <p className="record-meta">{sentenceCase(row.category)} · {row.slots ?? '—'} slots · 2 months {row.price == null ? 'Not recorded' : formatK(row.price * 2)} · 3 months {row.price == null ? '—' : formatK(row.price * 3)}</p>
                  {token ? <EditableStatus value={row.active ? 'Active' : 'Disabled'} options={['Active', 'Disabled']} label={`Status for ${row.name}`} onSave={(next) => changePlanStatus(row, next)} singleClick /> : <StatusChip value={row.active ? 'Active' : 'Disabled'} />}
                  {token && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingPlan(row)}>Edit plan</button>}
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
    </div>
  )
}

function WhatsAppDialog({ row, kind, onClose, onSave }) {
  const [error, setError] = useState('')
  return <VeDialog title={`WhatsApp · ${row?.name || row?.owner || ''}`} description="Enter a phone number or paste a WhatsApp link. A renewal message is prepared when the phone number is used." open={Boolean(row)} onClose={onClose}><form className="ve-action-form" onSubmit={async (event) => { event.preventDefault(); setError(''); const values = Object.fromEntries(new FormData(event.currentTarget)); const phone = String(values.phone || '').trim(); const link = String(values.link || '').trim() || whatsappHref({ name: row?.name || row?.owner, phone, products: kind === 'family' ? row?.plan : row?.products, dueDate: row?.dueDate }); try { await onSave(link, phone); onClose(); window.open(link, '_blank', 'noopener,noreferrer') } catch (cause) { setError(cause.message) } }}><label>Phone<input name="phone" type="tel" defaultValue={row?.phone || ''} placeholder="097…" /></label><label className="ve-action-wide">WhatsApp link<input name="link" type="url" defaultValue={row?.whatsappLink || ''} placeholder="https://wa.me/…" /></label><div className="ve-action-submit"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary">Save and open WhatsApp</button></div></form>{error && <p className="ve-form-error" role="alert">{error}</p>}</VeDialog>
}

function WhatsAppLink({ row, onSetup }) {
  const link = whatsappHref(row) || row.whatsappLink
  return link
    ? <a className="btn btn-sm ve-whatsapp-button" href={link} target="_blank" rel="noopener noreferrer">WhatsApp</a>
    : <button type="button" className="btn btn-sm ve-whatsapp-button" onClick={() => onSetup(row)}>WhatsApp</button>
}

function EditableStatus({ value, options, onSave, label, singleClick = false }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const tone = /disabled|inactive|disconnected|unpaid/i.test(value) ? 'amber' : 'green'
  const change = async () => {
    setBusy(true); setError('')
    try { await onSave(options.find((option) => option !== value) || value) } catch (cause) { setError(cause.message) } finally { setBusy(false) }
  }
  const action = singleClick ? 'Click to change' : 'Double click to change'
  return <span className="ve-edit-status"><button type="button" className={`chip ${tone}`} aria-label={`${label}: ${value}. ${action}.`} disabled={busy} title={action} onDoubleClick={(event) => { if (!singleClick) { event.stopPropagation(); change() } }} onClick={(event) => { event.stopPropagation(); if (singleClick || window.matchMedia('(pointer: coarse)').matches) change() }} onKeyDown={(event) => { if (!singleClick && (event.key === 'Enter' || event.key === ' ')) { event.stopPropagation(); change() } }}>{value}</button>{error && <span className="ve-inline-error" role="alert">{error}</span>}</span>
}

function Customers({ model, token, onCreated, previewActions }) {
  const [status, setStatus] = useState('All')
  const [transitioning, setTransitioning] = useState(null)
  const [query, setQuery] = useState('')
  const [productCustomer, setProductCustomer] = useState(null)
  const [selectedProducts, setSelectedProducts] = useState([])
  const [contact, setContact] = useState(null)
  const [productError, setProductError] = useState('')
  const [savingProduct, setSavingProduct] = useState(false)
  const [productVerification, setProductVerification] = useState(null)
  const [productReference, setProductReference] = useState('')
  const [familyFocus, setFamilyFocus] = useState(null)
  const [dueCustomer, setDueCustomer] = useState(null)
  const [duePayment, setDuePayment] = useState(null)
  const [dueReference, setDueReference] = useState('')
  const [duePaidProducts, setDuePaidProducts] = useState([])
  const [createDueTxn, setCreateDueTxn] = useState(false)
  const [duePaymentError, setDuePaymentError] = useState('')
  const [dueError, setDueError] = useState('')
  const [profileId, setProfileId] = useState('')
  const [editingContact, setEditingContact] = useState(null)
  const [contactError, setContactError] = useState('')
  const [savingContact, setSavingContact] = useState(false)
  const [leadCustomer, setLeadCustomer] = useState(null)
  const message = accessMessage(model.access.customers, '', COPY.customersBlocked)
  const rows = filterCustomers(model.customers, { status, query })
  const profile = model.customers.find((row) => row.id === profileId)
  const profileSeats = profile ? model.accounts.flatMap((account) => account.members.filter((member) => member.cid === profile.id).map((member) => ({ account, member }))) : []
  const paymentRows = profile ? customerPaymentRows(profile, model.income, model.bankTransactions, model.customers, model.products) : []
  const connectedCount = model.customers.filter((row) => row.status === 'CONNECTED').length
  const disconnectedCount = model.customers.filter((row) => row.status === 'DISCONNECTED').length
  const leadCount = model.customers.filter((row) => row.status === 'LEAD').length
  const comboCount = model.customers.filter((row) => String(row.products).split(',').filter((product) => product.trim() && product.trim() !== 'None').length > 1).length
  const productCounts = model.products.map((product) => ({ name: product.name, count: model.customers.filter((row) => String(row.products).split(',').some((name) => name.trim().toLowerCase() === product.name.toLowerCase())).length }))
  const emptyCopy = customerResultMessage(query, rows.length)
  const openProducts = (row) => { setProductCustomer(row); setSelectedProducts(String(row.products || '').split(',').map((part) => part.trim()).filter((part) => part && part !== 'None')); setProductError('') }
  const openDue = (row) => { if (dueLabel(row.dueDate, model.today) && previewActions) { setDuePayment(row); setDueReference(''); setDuePaidProducts(String(row.products).split(',').map((part) => part.trim()).filter((part) => part && part !== 'None').slice(0, 1)); setDuePaymentError('') } else { setDueError(''); setDueCustomer(row) } }
  const familyFor = (row) => {
    const seats = model.accounts.flatMap((account) => account.members.filter((member) => member.cid === row.id).map((member) => ({ account, member })))
    return seats.length ? <span className="ve-family-links">{seats.map(({ account, member }) => <button key={`${account.id}-${member.slot}`} type="button" className="ve-cell-edit" aria-haspopup="dialog" onClick={() => { setProfileId(''); setFamilyFocus({ account, customerId: row.id }) }}><Highlight text={`Family ${familyDisplayId(account.id)} · slot ${member.slot}`} query={query} /></button>)}</span> : 'No current slot'
  }
  const monthsPaid = (row) => { const latest = [...model.income.filter((item) => item.cid === row.id).map((item) => ({ date: item.date, months: item.months })), ...model.bankTransactions.filter((item) => item.customerId === row.id).map((item) => ({ date: item.date, months: item.monthsPaid }))].sort((a, b) => String(b.date).localeCompare(String(a.date)))[0]; return latest?.months || '—' }
  const customerStatus = (row) => row.status === 'LEAD' && token && previewActions ? <button type="button" className="chip ve-lead-chip" title="Double click to verify payment and connect" onDoubleClick={() => setLeadCustomer(row)} onClick={() => { if (window.matchMedia('(pointer: coarse)').matches) setLeadCustomer(row) }}>Lead</button> : transitioning?.id === row.id ? <span className="ve-status-progress" role="status">{transitioning.next === 'CONNECTED' ? 'Connecting…' : 'Disconnecting…'}</span> : token && ['CONNECTED', 'DISCONNECTED'].includes(row.status) ? <EditableStatus value={row.status} options={['CONNECTED', 'DISCONNECTED']} label={`Status for ${row.name}`} onSave={async (next) => { setTransitioning({ id: row.id, next }); try { await new Promise((resolve) => setTimeout(resolve, 3500)); if (previewActions) await previewActions.customerStatus(row.id, next); else await updateCustomerStatus(token, row.id, next); await onCreated() } finally { setTransitioning(null) } }} /> : <StatusMark value={row.status} />
  return (
    <>
      <h2 className="sr-only">Customers</h2>
      <CompleteLead customer={leadCustomer} model={model} onClose={() => setLeadCustomer(null)} onCreated={onCreated} previewActions={previewActions} />
      <FamilyModal account={familyFocus?.account} accounts={model.accounts} highlightCustomerId={familyFocus?.customerId} onClose={() => setFamilyFocus(null)} onMove={token ? async (source, member, targetId, targetSlot) => { if (previewActions) await previewActions.familyMember(source.id, member.slot, member.cid, targetId, targetSlot); else await moveFamilyMember(token, source.id, member.slot, member.cid, targetId, targetSlot); await onCreated(); setFamilyFocus(null) } : undefined} />
      <VeDialog title={profile?.name || 'Customer profile'} description={profile?.nickname ? `Also known as ${profile.nickname}` : 'Customer details and activity'} open={Boolean(profile)} onClose={() => setProfileId('')}>
        {profile && <div className="ve-customer-profile">
          <dl className="ve-profile-details">
            <div><dt>Customer ID</dt><dd>{profile.id}</dd></div>
            <div><dt>Status</dt><dd><StatusMark value={profile.status} /></dd></div>
            <div><dt>Phone</dt><dd>{profile.phone || 'Not recorded'}</dd></div>
            <div><dt>Email</dt><dd>{profile.email || 'Not recorded'}</dd></div>
            <div><dt>Products</dt><dd>{profile.products}</dd></div>
            <div><dt>Due date</dt><dd>{displayDate(profile.dueDate)}</dd></div>
            <div><dt>Joined</dt><dd>{profile.joined ? displayDate(profile.joined) : 'Not recorded'}</dd></div>
            <div><dt>Last payment</dt><dd>{profile.lastPayment ? `${paymentDate(profile.lastPayment.date)} · ${formatK(profile.lastPayment.amount)}` : 'No payment recorded'}</dd></div>
            <div><dt>LTV</dt><dd>{formatK(profile.totalSpent)}</dd></div>
          </dl>
          <div><h3>Family accounts and slots</h3><DataTable rows={profileSeats.map(({ account, member }) => ({ id: `${account.id}-${member.slot}`, account, member }))} empty="No current slot" columns={[{ key: 'family', label: 'Family ID', cell: (row) => familyDisplayId(row.account.id) }, { key: 'product', label: 'Product', cell: (row) => row.account.plan }, { key: 'slot', label: 'Slot', cell: (row) => row.member.slot }, { key: 'owner', label: 'Account owner', cell: (row) => row.account.owner }, { key: 'due', label: 'Due date', cell: (row) => displayDate(row.member.dueDate || row.account.dueDate) }]} /></div>
          <div><h3>Engagements and payments</h3><p className="stat-desc">Monthly amounts share the original transaction ID and payment date. Due dates are estimated from the current renewal date for the latest payment; older due dates are unavailable.</p><DataTable rows={paymentRows} empty="No payments recorded." columns={[{ key: 'paid', label: 'Paid on', cell: (row) => paymentDate(row.paidDate) }, { key: 'product', label: 'Product', cell: (row) => row.product }, { key: 'period', label: 'For month', cell: (row) => paymentDate(`${row.period}-01`) }, { key: 'amount', label: 'Amount', cell: (row) => formatK(row.amount) }, { key: 'due', label: 'Estimated due', cell: (row) => row.dueDate ? paymentDate(row.dueDate) : '—' }, { key: 'timing', label: 'Timing', cell: (row) => row.timing }, { key: 'reference', label: 'Transaction ID', cell: (row) => row.reference }]} /></div>
          <WhatsAppLink row={profile} onSetup={(row) => { setProfileId(''); setContact(row) }} />
          {token && <button type="button" className="btn btn-ghost" onClick={() => { setEditingContact(profile); setContactError(''); setProfileId('') }}>Edit customer details</button>}
        </div>}
      </VeDialog>
      <VeDialog title={`Edit customer · ${editingContact?.id || ''}`} description="Update the customer's contact details in VE." open={Boolean(editingContact)} onClose={() => setEditingContact(null)}><form className="ve-action-form" onSubmit={async (event) => { event.preventDefault(); if (savingContact) return; setSavingContact(true); setContactError(''); try { const values = Object.fromEntries(new FormData(event.currentTarget)); if (previewActions) await previewActions.customerContact(editingContact.id, values); else await updateCustomerContact(token, editingContact.id, values); await onCreated(); setEditingContact(null) } catch (cause) { setContactError(cause.message) } finally { setSavingContact(false) } }}><label>Name<input name="name" defaultValue={editingContact?.name || ''} required /></label><label>Nickname<input name="nickname" defaultValue={editingContact?.nickname || ''} /></label><label>Phone number<input name="phone" type="tel" inputMode="tel" autoComplete="tel" defaultValue={editingContact?.phone || ''} placeholder="e.g. +260 97 123 4567" /></label><label>Email address<input name="email" type="email" autoComplete="email" defaultValue={editingContact?.email || ''} /></label><div className="ve-action-submit"><button type="button" className="btn btn-ghost" onClick={() => setEditingContact(null)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={savingContact}>{savingContact ? 'Saving…' : 'Save changes'}</button></div></form>{contactError && <p className="ve-form-error" role="alert">{contactError}</p>}</VeDialog>
      <VeDialog title={`Record renewal · ${duePayment?.name || ''}`} description="Match a recent unclaimed income transaction and the products covered." open={Boolean(duePayment)} onClose={() => setDuePayment(null)}><form className="ve-action-form" onSubmit={async (event) => { event.preventDefault(); setDuePaymentError(''); try { const additions = duePaidProducts.filter((product) => !String(duePayment.products).split(',').map((item) => item.trim()).includes(product)); if (additions.length) await previewActions.addProductPayment(duePayment.id, [...new Set([...String(duePayment.products).split(',').map((item) => item.trim()).filter(Boolean), ...additions])], additions, dueReference, Object.fromEntries(new FormData(event.currentTarget))); else await previewActions.recordCustomerPayment(duePayment.id, dueReference, duePaidProducts); await onCreated(); setDuePayment(null) } catch (cause) { setDuePaymentError(cause.message) } }}><label className="ve-action-wide">Transaction ID<TransactionPicker model={model} customerId={duePayment?.id || ''} value={dueReference} onChange={setDueReference} onMissing={(reference) => { setDueReference(reference); setCreateDueTxn(true) }} /></label><fieldset className="ve-product-choices ve-action-wide"><legend>Products covered</legend>{model.products.filter((product) => product.active).map((product) => <label key={product.id}><input type="checkbox" checked={duePaidProducts.includes(product.name)} onChange={(event) => setDuePaidProducts((current) => event.target.checked ? [...current, product.name] : current.filter((name) => name !== product.name))} />{product.name}</label>)}</fieldset>{duePayment && <PaymentFamilyFields model={model} products={duePaidProducts.filter((product) => !String(duePayment.products).split(',').map((item) => item.trim()).includes(product))} />}<div className="ve-action-submit"><button type="button" className="btn btn-ghost" onClick={() => setDuePayment(null)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={!dueReference || !duePaidProducts.length}>Verify and save</button></div></form>{duePaymentError && <p className="ve-form-error" role="alert">{duePaymentError}</p>}</VeDialog>
      <AddFundTransaction token={token} model={model} onCreated={onCreated} open={createDueTxn} onClose={() => setCreateDueTxn(false)} previewActions={previewActions} initial={duePayment ? { direction: 'income', payer: duePayment.name, payerCid: duePayment.id, reference: dueReference, products: duePaidProducts, category: duePaidProducts[0] } : null} />
      <VeDialog title={`Edit due date · ${dueCustomer?.name || ''}`} description="The date was calculated when the payment was matched. Change it here when the customer's renewal date changes." open={Boolean(dueCustomer)} onClose={() => setDueCustomer(null)}><form className="ve-action-form" onSubmit={async (event) => { event.preventDefault(); setDueError(''); const values = Object.fromEntries(new FormData(event.currentTarget)); try { if (previewActions) await previewActions.customerDueDate(dueCustomer.id, values.due_date); else await updateCustomerDueDate(token, dueCustomer.id, values.due_date); await onCreated(); setDueCustomer(null) } catch (cause) { setDueError(cause.message) } }}><div className="ve-action-wide ve-product-due-list">{Object.entries(dueCustomer?.productDueDates || {}).map(([product, date]) => <div key={product}><strong>{product}</strong><span>{displayDate(date)}</span></div>)}</div><label>Due date<input name="due_date" type="date" defaultValue={dueCustomer?.dueDate === 'Not dated' ? '' : dueCustomer?.dueDate || ''} /></label><div className="ve-action-submit"><button type="button" className="btn btn-ghost" onClick={() => setDueCustomer(null)}>Cancel</button><button type="submit" className="btn btn-primary">Save date</button></div></form>{dueError && <p className="ve-form-error" role="alert">{dueError}</p>}</VeDialog>
      {message ? <Message>{message}</Message> : (<>
        <section className="ve-summary ve-customer-summary" aria-label="Customer summary"><Tile label="Connected" value={connectedCount} /><Tile label="Disconnected" value={disconnectedCount} /><Tile label="Combo plans" value={comboCount} /><Tile label="Total LTV" value={formatK(model.customers.reduce((sum, row) => sum + row.totalSpent, 0))} /></section>
        <section className="ve-product-summary" aria-label="Customers by product">{productCounts.map((item) => <div key={item.name} className="card"><span>{item.name}</span><strong>{item.count}</strong></div>)}<div className="card"><span>Leads</span><strong>{leadCount}</strong></div></section>
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="card-body">
            <div className="ve-customer-controls">
              <SearchField id="ve-customer-search" label="Search customers" placeholder="Search for name, phone number or product" value={query} onChange={setQuery} />
              <div className="ve-customer-status-filter" role="group" aria-label="Filter customers by status">{[['CONNECTED', 'connected', 'Connected'], ['DISCONNECTED', 'disconnected', 'Disconnected']].map(([value, icon, label]) => <button key={value} type="button" aria-label={`Show ${label.toLowerCase()} customers`} aria-pressed={status === value} title={status === value ? `Show all customers` : `Show ${label.toLowerCase()} customers`} onClick={() => setStatus((current) => current === value ? 'All' : value)}><NavIcon name={icon} /><span>{label}</span></button>)}</div>
            </div>
            <div className="ve-customer-table">
            <DataTable
              rows={rows}
              empty={emptyCopy}
              rowClass={(row) => transitioning?.id === row.id ? 've-customer-transitioning' : ''}
              columns={[
                { key: 'cid', label: <ColumnLabel icon="hash">CID</ColumnLabel>, cell: (row) => <Highlight text={row.id} query={query} /> },
                { key: 'name', label: <ColumnLabel icon="user">Name</ColumnLabel>, cell: (row) => <button type="button" className="ve-cell-edit ve-customer-name" aria-haspopup="dialog" onClick={() => setProfileId(row.id)}><Highlight text={row.name} query={query} />{row.nickname && <small className="ve-nickname"><Highlight text={row.nickname} query={query} /></small>}{row.phone && <small className="ve-nickname"><Highlight text={row.phone} query={query} /></small>}</button> },
                { key: 'due', label: <ColumnLabel icon="calendar">Due date</ColumnLabel>, cell: (row) => token ? <button type="button" className="ve-cell-edit" onClick={() => openDue(row)} aria-label={`${dueLabel(row.dueDate, model.today) ? 'Record payment' : 'Edit due date'} for ${row.name}`}>{displayDate(row.dueDate)}{dueLabel(row.dueDate, model.today) && <span className="chip ve-due-chip">{dueLabel(row.dueDate, model.today)}</span>}</button> : <>{displayDate(row.dueDate)}{dueLabel(row.dueDate, model.today) && <span className="chip ve-due-chip">{dueLabel(row.dueDate, model.today)}</span>}</> },
                { key: 'products', label: <ColumnLabel icon="package">Products</ColumnLabel>, cell: (row) => <button type="button" className="ve-product-button" title="Edit products" onClick={() => openProducts(row)}>{String(row.products).split(',').map((product) => <span key={product} className={`ve-product-pill ve-product-${product.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}><Highlight text={product.trim()} query={query} /></span>)}</button> },
                { key: 'status', label: <ColumnLabel icon="activity">Status</ColumnLabel>, cell: customerStatus },
                { key: 'family', label: <ColumnLabel icon="layers">Family / slot</ColumnLabel>, cell: familyFor },
                { key: 'monthsPaid', label: <ColumnLabel icon="calendar">Months paid</ColumnLabel>, className: 've-center-number', cell: monthsPaid },
                { key: 'lastAmount', label: <ColumnLabel icon="wallet">Last amount</ColumnLabel>, cell: (row) => row.lastPayment ? formatK(row.lastPayment.amount) : '—' },
                { key: 'spent', label: <ColumnLabel icon="wallet">LTV</ColumnLabel>, cell: (row) => formatK(row.totalSpent) },
                { key: 'whatsapp', label: <ColumnLabel icon="message">WhatsApp</ColumnLabel>, cell: (row) => <WhatsAppLink row={row} onSetup={setContact} /> },
              ]}
            />
            </div>
            <ul className="ve-customer-cards record-cards">
              {rows.length ? rows.map((row) => (
                <li key={row.id} className={`record-card ve-customer-card${transitioning?.id === row.id ? ' ve-customer-transitioning' : ''}`}>
                  <div className="record-line">
                    <div><small className="ve-nickname">CID {row.id}</small><button type="button" className="ve-cell-edit ve-customer-name" aria-haspopup="dialog" onClick={() => setProfileId(row.id)}>{row.name}</button></div>
                    {customerStatus(row)}
                  </div>
                  <button type="button" className="ve-cell-edit record-meta" onClick={() => openProducts(row)}>{row.products} · Edit products</button>
                  <button type="button" className="ve-cell-edit record-meta" onClick={() => openDue(row)}>Due date · {displayDate(row.dueDate)}</button>
                  <p className="record-meta">{familyFor(row)}</p>
                  <p className="record-meta">{row.lastPayment ? `Last payment ${paymentDate(row.lastPayment.date)} · ${formatK(row.lastPayment.amount)}` : 'No payment recorded'}</p>
                  <p className="record-meta">Months paid {monthsPaid(row)} · LTV {formatK(row.totalSpent)}</p>
                  <WhatsAppLink row={row} onSetup={setContact} />
                </li>
              )) : <li className="record-card"><p className="empty">{emptyCopy}</p></li>}
            </ul>
          </div>
        </section></>
      )}
      <VeDialog title={`Edit products · ${productCustomer?.name || ''}`} description="Checked products are assigned to this customer. Uncheck a product to remove it, or check another to add it." open={Boolean(productCustomer)} onClose={() => setProductCustomer(null)}><form className="ve-action-form" onSubmit={async (event) => { event.preventDefault(); setSavingProduct(true); setProductError(''); try { const existing = String(productCustomer.products).split(',').map((item) => item.trim()); const added = selectedProducts.filter((product) => !existing.includes(product)); if (added.length && previewActions) { setProductVerification({ customer: productCustomer, products: selectedProducts, added }); setProductReference(''); setProductCustomer(null); return } if (previewActions) await previewActions.customerProducts(productCustomer.id, selectedProducts); else await updateCustomerProducts(token, productCustomer.id, selectedProducts); await onCreated(); setProductCustomer(null) } catch (cause) { setProductError(cause.message) } finally { setSavingProduct(false) } }}><fieldset className="ve-product-choices ve-action-wide"><legend>Assigned products</legend>{model.products.filter((product) => product.active || selectedProducts.includes(product.name)).map((product) => <label key={product.id}><input type="checkbox" checked={selectedProducts.includes(product.name)} onChange={(event) => setSelectedProducts((current) => event.target.checked ? [...current, product.name] : current.filter((name) => name !== product.name))} />{product.name}</label>)}</fieldset><div className="ve-action-submit"><button className="btn btn-ghost" type="button" onClick={() => setProductCustomer(null)}>Cancel</button><button className="btn btn-primary" type="submit" disabled={savingProduct}>Save products</button></div></form>{productError && <p className="ve-form-error" role="alert">{productError}</p>}</VeDialog>
      <VeDialog title={`Verify added product · ${productVerification?.customer?.name || ''}`} description="A separate product needs a recent, unclaimed payment and its own family slot." open={Boolean(productVerification)} onClose={() => setProductVerification(null)}><form className="ve-action-form" onSubmit={async (event) => { event.preventDefault(); setProductError(''); try { await previewActions.addProductPayment(productVerification.customer.id, productVerification.products, productVerification.added, productReference, Object.fromEntries(new FormData(event.currentTarget))); await onCreated(); setProductVerification(null) } catch (cause) { setProductError(cause.message) } }}><label className="ve-action-wide">Transaction ID<TransactionPicker model={model} customerId={productVerification?.customer?.id || ''} value={productReference} onChange={setProductReference} /></label>{productVerification && <PaymentFamilyFields model={model} products={productVerification.added} />}<div className="ve-action-submit"><button type="button" className="btn btn-ghost" onClick={() => setProductVerification(null)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={!productReference}>Verify payment and add product</button></div></form>{productError && <p className="ve-form-error" role="alert">{productError}</p>}</VeDialog>
      <WhatsAppDialog row={contact} kind="customer" onClose={() => setContact(null)} onSave={async (link, phone) => { if (previewActions) await previewActions.customerWhatsApp(contact.id, link, phone); else await updateCustomerWhatsApp(token, contact.id, link, phone); await onCreated() }} />
    </>
  )
}

function accountCode(account) {
  const value = `${account.bank || ''} ${account.name || account.label || ''}`.toLowerCase()
  if (/first capital|\bfcb\b|usd account/.test(value)) return 'FCB'
  if (/\bfnb\b|first national/.test(value)) return 'FNB'
  if (/airtel/.test(value)) return 'Airtel'
  if (/\bmtn\b/.test(value)) return 'MTN'
  return account.name || account.label || 'Account'
}

function moneyLabel(account) {
  if (account.balance == null) return '—'
  return account.currency === 'USD' ? displayMoney(account.balance, 'USD') : formatK(account.balance)
}

function Accounts({ model, token, onCreated, open, onClose, previewActions }) {
  const access = model.access.bankAccounts
  const readable = access === 'ok' || access === 'empty'
  const transactionsReadable = ['ok', 'empty'].includes(model.access.bankTransactions)
  const [newAccounts, setNewAccounts] = useState([])
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const [selectedAccount, setSelectedAccount] = useState(null)
  const rows = [...(readable && access === 'ok' ? paymentAccounts(model.bankAccounts, model.bankTransactions) : []), ...newAccounts]
  async function addAccount(event) {
    event.preventDefault()
    if (saving) return
    const values = Object.fromEntries(new FormData(event.currentTarget).entries())
    const label = String(values.label || '').trim()
    if (!label) { setProblem('Enter an account name.'); return }
    if (rows.some((row) => row.name.toLowerCase() === label.toLowerCase() && row.currency === values.currency)) { setProblem('This account name and currency already exist.'); return }
    const client = previewActions ? null : createVeClient(import.meta.env, token)
    if (!client && !previewActions) { setProblem('Sign in to add a fund account.'); return }
    setSaving(true); setProblem('')
    try {
      const result = previewActions ? await previewActions.account(values) : await client.from('ve_bank_accounts').insert({ label, bank: values.bank, currency: values.currency, account_last4: String(values.account_last4 || '').trim() || null, opening_balance: values.opening_balance === '' ? null : Number(values.opening_balance) }).select('id,label,bank,currency,account_last4,opening_balance').single()
      if (result?.error) { setProblem(`Could not add account: ${result.error.message}`); return }
      if (!previewActions) setNewAccounts((old) => [...old, { id: String(result.data.id), name: result.data.label, currency: result.data.currency, last4: result.data.account_last4, balance: result.data.opening_balance == null ? null : Number(result.data.opening_balance) }])
      await onCreated()
      setNewAccounts([])
      onClose()
    } catch (error) { setProblem(`Could not add account: ${error.message}`) } finally { setSaving(false) }
  }
  const period = useReportingPeriod(model.today)
  const { start, end } = periodBounds(period)
  const performance = accountPerformance(rows, model.bankTransactions, start, end)
  const daily = accountDailyRows(rows, model.bankTransactions, start, end)
  const month = model.today.slice(0, 7)
  const currentIncome = (model.financeRows?.incomeRows || model.income).filter((row) => row.date.startsWith(month)).reduce((sum, row) => sum + row.amount, 0)
  const currentExpenses = (model.financeRows?.expenseRows || model.expenses).filter((row) => row.date.startsWith(month)).reduce((sum, row) => sum + row.amount, 0)
  const currentProfit = model.overview.finance.profit == null ? null : currentIncome - currentExpenses
  const familyProgress = Math.min(100, model.activeAccounts.length / VE_FAMILY_GOAL * 100)
  const profitProgress = currentProfit == null ? 0 : Math.min(100, Math.max(0, currentProfit) / VE_MONTHLY_PROFIT_GOAL * 100)
  const occupiedSlots = model.activeAccounts.reduce((sum, account) => sum + account.slotsTaken, 0)
  const estimatedCustomers = model.activeAccounts.length && occupiedSlots ? Math.ceil(occupiedSlots / model.activeAccounts.length * VE_FAMILY_GOAL) : null
  const connectedCustomers = model.customers.filter((customer) => customer.status === 'CONNECTED').length
  const customerProgress = estimatedCustomers ? Math.min(100, connectedCustomers / estimatedCustomers * 100) : 0
  return (
    <>
      <h2 className="sr-only">Accounts</h2>
      {readable && token ? <VeDialog title="New fund account" description="Add a provider account. You can add linked cards and the visible balance after saving." open={open} onClose={onClose}><form onSubmit={addAccount} className="ve-account-form"><label>Name<input name="label" required placeholder="e.g. First Capital Bank Dollar" /></label><label>Provider<select name="bank"><option>Airtel</option><option>MTN</option><option>FNB</option><option>First Capital Bank</option></select></label><label>Currency<select name="currency"><option>ZMW</option><option>USD</option></select></label><label>Last four digits<input name="account_last4" inputMode="numeric" maxLength="4" /></label><label>Opening balance<input name="opening_balance" type="number" step="0.01" placeholder="Unknown" /></label><div className="ve-action-submit"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save account'}</button></div></form>{problem && <p role="alert" className="ve-form-error">{problem}</p>}</VeDialog> : null}
      <VeDialog title={selectedAccount?.name || 'Fund account'} description="Edit the account name and review its recorded movements." open={Boolean(selectedAccount)} onClose={() => setSelectedAccount(null)}>
        <form className="ve-action-form" onSubmit={async (event) => {
          event.preventDefault()
          setProblem('')
          const values = Object.fromEntries(new FormData(event.currentTarget))
          const label = String(values.label || '').trim()
          if (!label) { setProblem('Enter an account name.'); return }
          try {
            const reported_balance = values.reported_balance === '' ? null : Number(values.reported_balance)
            if (reported_balance != null && !Number.isFinite(reported_balance)) throw new Error('Enter a valid balance.')
            if (previewActions) await previewActions.accountDetails(selectedAccount.id, { label, reported_balance })
            else {
              const result = await createVeClient(import.meta.env, token).from('ve_bank_accounts').update({ label, reported_balance }).eq('id', selectedAccount.id).select('id').single()
              if (result.error) throw result.error
            }
            await onCreated()
            setSelectedAccount(null)
          } catch (cause) { setProblem(cause.message) }
        }}>
          <label>Account name<input name="label" defaultValue={selectedAccount?.name || ''} required /></label>
          <label>Balance shown in account<input name="reported_balance" type="number" step="0.01" defaultValue={selectedAccount?.balance ?? ''} /></label>
          <div className="ve-action-submit"><button type="button" className="btn btn-ghost" onClick={() => setSelectedAccount(null)}>Cancel</button><button type="submit" className="btn btn-primary">Save account</button></div>
        </form>
        {problem && <p role="alert" className="ve-form-error">{problem}</p>}
        <h3>Recorded transactions</h3>
        <DataTable rows={selectedAccount ? model.bankTransactions.filter((row) => row.accountId === selectedAccount.id) : []} empty="No transactions recorded for this account." columns={[
          { key: 'date', label: 'Date', cell: (row) => paymentDate(row.date) },
          { key: 'description', label: 'Description', cell: (row) => row.description || row.category || '—' },
          { key: 'category', label: 'Category', cell: (row) => row.category || '—' },
          { key: 'reference', label: 'Transaction ID', cell: (row) => row.reference || '—' },
          { key: 'amount', label: 'Amount', cell: (row) => displayMoney(row.amount, selectedAccount?.currency || 'ZMW') },
        ]} />
      </VeDialog>
      {!readable ? <Message>{accessMessage(access, '', COPY.bankAccountsBlocked)}</Message> : !transactionsReadable ? <Message>{accessMessage(model.access.bankTransactions, '', COPY.bankTxnsBlocked)}</Message> : (
        rows.length ? (
          <>
          <section className="ve-fund-account-tiles" aria-label="Fund accounts">{rows.map((account) => <button type="button" key={account.id} className={`card ve-fund-account-tile ve-account-${accountCode(account).toLowerCase()}`} onClick={() => { setProblem(''); setSelectedAccount(account) }}><strong>{accountCode(account)}</strong><span className="num">{moneyLabel(account)}</span><small>{account.currency}</small></button>)}</section>
          <Panel title="Fund account performance" note="VE targets are shown against recorded progress. Profit is for the current month; account movements below follow the selected reporting period.">
            <div className="ve-goal-progress"><div><span>Active families</span><strong>{model.activeAccounts.length} / {VE_FAMILY_GOAL}</strong><div className="ve-goal-track" role="progressbar" aria-label="Active family goal" aria-valuenow={Math.min(VE_FAMILY_GOAL, model.activeAccounts.length)} aria-valuemin={0} aria-valuemax={VE_FAMILY_GOAL}><i style={{ width: `${familyProgress}%` }} /></div></div><div><span>Monthly profit</span><strong>{currentProfit == null ? 'Unavailable' : `${formatK(currentProfit)} / K 30K`}</strong><div className="ve-goal-track" role="progressbar" aria-label="Monthly profit goal" aria-valuenow={Math.min(VE_MONTHLY_PROFIT_GOAL, Math.max(0, currentProfit || 0))} aria-valuemin={0} aria-valuemax={VE_MONTHLY_PROFIT_GOAL}><i style={{ width: `${profitProgress}%` }} /></div></div><div><span>Connected customers · estimated target</span><strong>{estimatedCustomers ? `${connectedCustomers} / ${estimatedCustomers}` : 'Insufficient data'}</strong><div className="ve-goal-track" role="progressbar" aria-label="Connected customer estimated goal" aria-valuenow={Math.round(customerProgress)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${customerProgress}%` }} /></div></div></div>
          </Panel>
          <Panel title={`Account flows · ${period.label}`} note="Each bar compares recorded income and expenses for one account. Internal transfers are excluded; ZMW and USD accounts are charted separately.">
            {['ZMW', 'USD'].map((currency) => {
              const peers = performance.filter((item) => item.currency === currency)
              if (!peers.length) return null
              const max = Math.max(1, ...peers.map((item) => Math.max(item.income, item.expenses)))
              return <div key={currency} className="ve-account-flow-group">{peers.map((item) => <div key={item.id} className="ve-account-flow-row"><strong>{accountCode(item)}</strong><div><span>Income</span><div className="ve-account-flow-track"><i style={{ width: `${item.income / max * 100}%` }} /></div><b>{displayMoney(item.income, currency)}</b></div><div><span>Expenses</span><div className="ve-account-flow-track is-expense"><i style={{ width: `${item.expenses / max * 100}%` }} /></div><b>{displayMoney(item.expenses, currency)}</b></div></div>)}</div>
            })}
          </Panel>
          <Panel title="Income and expense mix" note="These rings show the share of incoming and outgoing recorded activity in each currency during the selected period. They do not include transfers.">
            <div className="ve-account-pies">{['ZMW', 'USD'].map((currency) => { const peers = performance.filter((item) => item.currency === currency); if (!peers.length) return null; const income = peers.reduce((sum, item) => sum + item.income, 0); const expenses = peers.reduce((sum, item) => sum + item.expenses, 0); const share = income + expenses ? income / (income + expenses) * 100 : 0; return <div key={currency} className="ve-account-pie-card"><div className="ve-account-pie" role="img" aria-label={`${currency}: income ${displayMoney(income, currency)}, expenses ${displayMoney(expenses, currency)}`} style={{ background: income + expenses ? `conic-gradient(#1454a8 ${share}%, #ec7d66 ${share}% 100%)` : '#dce7f4' }} /><div><strong>{currency}</strong><span>● Income {displayMoney(income, currency)}</span><span>● Expenses {displayMoney(expenses, currency)}</span></div></div> })}</div>
          </Panel>
          <Panel title="Which days had activity" note="Daily figures come from recorded fund-account movements in the selected period. Transfer entries are counted separately and do not increase income or expenses.">
            <DataTable rows={daily} empty="No dated account transactions in this period." columns={[{ key: 'date', label: 'Day', cell: (row) => paymentDate(row.date) }, { key: 'account', label: 'Account', cell: (row) => row.account }, { key: 'count', label: 'Entries', cell: (row) => row.count }, { key: 'income', label: 'Income', cell: (row) => displayMoney(row.income, row.currency) }, { key: 'expenses', label: 'Expenses', cell: (row) => displayMoney(row.expenses, row.currency) }, { key: 'transfers', label: 'Transfer entries', cell: (row) => row.transfers }]} />
          </Panel>
          <Panel title="Account insights" note="Risk labels use only the recorded balance and transactions in this period. A missing balance needs review, and a quiet account may simply have no activity recorded.">
            <DataTable rows={performance} empty="No fund accounts recorded." columns={[{ key: 'name', label: 'Account', cell: (row) => accountCode(row) }, { key: 'currency', label: 'Currency', cell: (row) => row.currency }, { key: 'activity', label: 'Transactions', cell: (row) => row.activity }, { key: 'income', label: 'Income', cell: (row) => displayMoney(row.income, row.currency) }, { key: 'expenses', label: 'Expenses', cell: (row) => displayMoney(row.expenses, row.currency) }, { key: 'balance', label: 'Balance', cell: (row) => moneyLabel(row) }, { key: 'status', label: 'Insight', cell: (row) => <><StatusChip value={accountInsight(row).status} /> <span>{accountInsight(row).reason}</span></> }]} />
          </Panel>
          </>
        ) : <Message>{COPY.paymentAccountsEmpty}</Message>
      )}
    </>
  )
}

function calendarCells(month) {
  const [year, number] = month.month.split('-').map(Number)
  const first = (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate()
  const days = new Map(month.dates.map((day) => [day.date, day.rows]))
  return [...Array(first).fill(null), ...Array.from({ length: count }, (_, offset) => {
    const date = `${year}-${String(number).padStart(2, '0')}-${String(offset + 1).padStart(2, '0')}`
    return { date, day: offset + 1, rows: days.get(date) || [] }
  })]
}

function CalendarTotals({ rows, expected = [] }) {
  const byCurrency = new Map()
  for (const row of rows) {
    const currency = row.currency || 'ZMW'
    const values = byCurrency.get(currency) || { income: 0, expenses: 0 }
    values[row.direction === 'in' ? 'income' : 'expenses'] += row.amount
    byCurrency.set(currency, values)
  }
  const planned = new Map()
  for (const line of expected) planned.set(line.currency, (planned.get(line.currency) || 0) + line.amount)
  return <>{[...planned].map(([currency, amount]) => <div key={`planned-${currency}`} className="ve-calendar-totals"><span className="ve-expense is-planned" title="Estimated expense" aria-label={`Estimated expense ${displayMoney(amount, currency)}`}>−{displayMoney(amount, currency)}</span></div>)}{[...byCurrency].map(([currency, totals]) => <div key={currency} className="ve-calendar-totals">{totals.income > 0 && <span className="ve-income">+{currency === 'USD' ? displayMoney(totals.income, 'USD') : formatK(totals.income)}</span>}{totals.expenses > 0 && <span className="ve-expense">−{currency === 'USD' ? displayMoney(totals.expenses, 'USD') : formatK(totals.expenses)}</span>}</div>)}</>
}

function Funds({ model, token, onCreated, previewActions }) {
  const [view, setView] = useState('Table')
  const [selectedTxn, setSelectedTxn] = useState(null)
  const [selectedDay, setSelectedDay] = useState(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [editError, setEditError] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const period = useReportingPeriod(model.today)
  const ordersReadable = model.access.orders === 'ok' || model.access.orders === 'empty'
  const expensesReadable = model.access.expenses === 'ok' || model.access.expenses === 'empty'
  const bankReadable = model.access.bankTransactions === 'ok' || model.access.bankTransactions === 'empty'
  const bankAccounts = new Map(model.bankAccounts.map((account) => [account.id, account]))
  const bankMovements = bankReadable ? model.bankTransactions.map((row) => ({ id: `bank-${row.id}`, bankId: row.id, cid: row.customerId, date: row.date, description: row.description || row.reference || 'Bank transaction', direction: row.amount >= 0 ? 'in' : 'out', amount: Math.abs(row.amount), months: row.monthsPaid, currency: bankAccounts.get(row.accountId)?.currency || 'ZMW', accountId: row.accountId, accountName: bankAccounts.get(row.accountId)?.label || 'Unknown account', txnAt: row.txnAt, source: 'Bank', customerId: row.customerId, dueAtPayment: row.dueAtPayment, category: row.category, reference: row.reference, familyAccountId: row.familyAccountId, slot: row.slot, fxRate: row.fxRate, fxSource: row.fxSource, fxEvidence: row.fxEvidence, fxQuotedAt: row.fxQuotedAt, transferGroup: row.transferGroup })) : []
  const movements = [...fundMovements(ordersReadable ? model.income : [], expensesReadable ? model.expenses : []).map((row) => ({ ...row, source: row.direction === 'in' ? 'Order' : 'Expense', accountName: bankAccounts.get(row.accountId)?.label || matchedFundAccount(row, model.bankTransactions, model.bankAccounts) || 'Unassigned' })), ...bankMovements]
  const groups = fundsGrouped(fundsInPeriod(movements, period))
  const calendarGroups = fundsGrouped(fundsInPeriod(monthlyPaymentAllocations(movements), period))
  const calendarMonths = monthsInPeriod(period).map((key) => calendarGroups.find((group) => group.month === key) || { month: key, label: monthLabel(key), dates: [] })
  const expectedByDay = plannedExpenseDays(model.accounts, model.products, model.forecast, model.today)
  const allRows = groups.flatMap((month) => month.dates.flatMap((day) => day.rows))
  const summaryCurrencies = [...new Set(allRows.map((row) => row.currency || 'ZMW'))].sort((a, b) => (a === 'ZMW' ? -1 : b === 'ZMW' ? 1 : a.localeCompare(b)))
  const summaries = summaryCurrencies.map((currency) => ({ currency, ...fundSummary(allRows.filter((row) => (row.currency || 'ZMW') === currency)) }))
  const summaryCounts = fundSummary(allRows).counts
  const summaryAmount = (kind) => {
    const amounts = summaries.filter((item) => Math.abs(item.totals[kind]) >= 0.005).map((item) => displayMoney(item.totals[kind], item.currency))
    return { primary: amounts[0] || formatK(0), extra: amounts.slice(1).join(' · ') }
  }
  const balanceEnd = periodBounds(period).end
  const accountBalances = model.bankAccounts.map((account) => ({ currency: account.currency || 'ZMW', amount: accountClosingBalance(account, model.bankTransactions, balanceEnd) }))
  const balanceCurrencies = [...new Set(accountBalances.map((item) => item.currency))].sort((a, b) => (a === 'ZMW' ? -1 : b === 'ZMW' ? 1 : a.localeCompare(b)))
  const remaining = balanceCurrencies.map((currency) => {
    const mine = accountBalances.filter((item) => item.currency === currency)
    return mine.some((item) => item.amount == null) ? `${currency} balance unavailable` : displayMoney(mine.reduce((sum, item) => sum + item.amount, 0), currency)
  })
  const calendarRowCount = calendarGroups.reduce((sum, month) => sum + month.dates.reduce((count, day) => count + day.rows.length, 0), 0)
  const calendarBounds = periodBounds(period)
  const calendarHasPlanned = [...expectedByDay.keys()].some((date) => date >= calendarBounds.start && date <= calendarBounds.end)
  const productFor = (row) => fundProduct(row, model.income, model.products)
  const productOptions = [...new Set(allRows.flatMap((row) => productFor(row).split(/\s+\+\s+/)).filter((name) => name !== 'Unassigned product'))].sort()
  const flow = (row) => (row.transferGroup && row.category !== 'Transaction fees') || /transfer/i.test(row.category || '') ? 'Transfer' : row.direction === 'in' ? 'Income' : 'Expense'
  const accountChip = (name) => { const code = accountCode({ name }); return <span className={`chip ve-account-chip ve-account-${code.toLowerCase()}`}>{code}</span> }
  const accountCell = (row) => { if (!row.transferGroup || row.category === 'Transaction fees') return accountChip(row.accountName); const pair = bankMovements.filter((item) => item.transferGroup === row.transferGroup); const source = pair.find((item) => item.direction === 'out'); const target = pair.find((item) => item.direction === 'in'); return source && target ? <span className="ve-transfer-accounts">{accountChip(source.accountName)}<span aria-hidden="true">·</span>{accountChip(target.accountName)}</span> : accountChip(row.accountName) }
  const categories = [...new Set([...allRows.map((row) => row.category).filter((item) => item && !/^(transfer_in|internal_transfer_out)$/i.test(item)), ...model.products.filter((item) => item.active).map((item) => item.name), ...productOptions, 'Transfer'])].sort()
  const visibleRows = allRows.filter((row) => (!category || row.category === category || productFor(row).split(/\s+\+\s+/).includes(category) || (category === 'Transfer' && flow(row) === 'Transfer')) && [row.description, row.source, row.category, row.reference, productFor(row), transactionAssociation(row, model.accounts)].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const displayedAmount = (row) => { const signed = (row.direction === 'in' ? 1 : -1) * row.amount; return row.currency === 'USD' && row.fxRate ? formatK(signed * row.fxRate) : row.currency === 'USD' ? displayMoney(signed, 'USD') : formatK(signed) }
  const viewSwitch = <div className="ve-view-switch" role="group" aria-label="Transaction view">{['Table', 'Calendar'].map((option) => <button key={option} type="button" aria-label={`${option} view`} title={`${option} view`} aria-pressed={view === option} onClick={() => setView(option)}><NavIcon name={option === 'Table' ? 'table' : 'calendar'} /></button>)}</div>
  const openCalendarRow = (row) => { setSelectedDay(null); setSelectedTxn(row.sourceTransactionId ? movements.find((item) => item.id === row.sourceTransactionId) || row : row) }
  return (
    <>
      <h2 className="sr-only">Funds</h2>
      {!ordersReadable && <Message>{accessMessage(model.access.orders, '', COPY.ordersBlocked)}</Message>}
      {!expensesReadable && <Message>{accessMessage(model.access.expenses, '', COPY.expensesBlocked)}</Message>}
      {!bankReadable && <Message>{accessMessage(model.access.bankTransactions, '', COPY.bankTxnsBlocked)}</Message>}
      {ordersReadable && expensesReadable && bankReadable && <section className="ve-funds-summary-group" aria-label={`Transaction summary for ${period.label}`}><p className="ve-funds-summary-caption">{period.label}</p><div className="ve-summary ve-funds-summary"><Tile label="Income" value={summaryAmount('income').primary} detail={[summaryAmount('income').extra, `${summaryCounts.income} transactions`].filter(Boolean).join(' · ')} /><Tile label="Expenses" value={summaryAmount('expenses').primary} detail={[summaryAmount('expenses').extra, `${summaryCounts.expenses} transactions`].filter(Boolean).join(' · ')} /><Tile label="Transfers" value={summaryAmount('transfers').primary} detail={[summaryAmount('transfers').extra, `${summaryCounts.transfers} transfers`].filter(Boolean).join(' · ')} /><Tile label="Net amount remaining" value={remaining[0] || '—'} detail={[...remaining.slice(1), `${summaryCounts.total} total transactions`].filter(Boolean).join(' · ')} /></div></section>}
      <Panel title="Transactions" action={viewSwitch} note={view === 'Table' ? 'Click a row to edit its amount, account, transaction ID, category, date, family and slot.' : null}>
      {view === 'Table' && allRows.length ? <><div className="ve-customer-controls"><SearchField id="ve-funds-search" label="Search transactions" placeholder="Search details, family or reference" value={query} onChange={setQuery} /><label className="ve-filter"><span className="sr-only">Category</span><select aria-label="Filter transactions by category" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></label></div><DataTable rows={visibleRows} empty="No transactions match these filters." onRow={(row) => { setSelectedTxn(row); setEditError('') }} columns={[
        { key: 'date', label: 'Date', cell: (row) => paymentDate(row.date) },
        { key: 'description', label: 'Transaction ID', cell: (row) => row.reference || '—' },
        { key: 'source', label: 'Account', cell: accountCell },
        { key: 'product', label: 'Category', cell: (row) => flow(row) === 'Transfer' ? 'Transfer' : row.category || productFor(row) },
        { key: 'direction', label: 'Flow', cell: (row) => <span className={`chip ve-flow-${flow(row).toLowerCase()}`}>{flow(row)}</span> },
        { key: 'months', label: 'Months', className: 'num', cell: (row) => row.months ?? '—' },
        { key: 'family', label: 'Family / slot', cell: (row) => transactionAssociation(row, model.accounts) },
        { key: 'fx', label: 'FX quote', cell: (row) => row.fxRate ? `${formatRate(row.fxRate)} ZMW / USD${row.fxSource ? ` · ${row.fxSource}` : ''}${row.fxQuotedAt ? ` · ${displayDate(row.fxQuotedAt)}` : ''}${row.fxEvidence ? ` · ${row.fxEvidence}` : ''}` : '—' },
        { key: 'amount', label: 'Amount', className: 'num ve-fund-amount', cell: (row) => <span className={flow(row) === 'Expense' ? 'is-expense' : ''}>{displayedAmount(row)}</span> },
      ]} /></> : view === 'Table' ? <Message>{COPY.fundsPeriodEmpty}</Message> : null}
      {view === 'Calendar' && !calendarRowCount && !calendarHasPlanned && <Message>{COPY.fundsPeriodEmpty}</Message>}
      {view === 'Calendar' ? calendarMonths.map((month) => (
        <section key={month.month} className="ve-month ve-calendar" aria-label={month.label}>
          <h3>{month.label}</h3>
          <div className="ve-calendar-scroll"><div className="ve-calendar-grid">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((name) => <strong key={name} className="ve-calendar-weekday">{name}</strong>)}
            {calendarCells(month).map((day, index) => day ? <button type="button" key={day.date} className={`ve-calendar-cell${day.rows.length ? ' has-movements' : ''}`} onClick={() => setSelectedDay({ ...day, planned: expectedByDay.get(day.date) || [] })} aria-label={`${paymentDate(day.date)}: view transactions`}><span className="ve-calendar-date">{day.day}</span><CalendarTotals rows={day.rows} expected={expectedByDay.get(day.date) || []} /></button> : <div key={`blank-${index}`} className="ve-calendar-cell is-empty" aria-hidden="true" />)}
          </div></div>
        </section>
      )) : null}
      </Panel>
      <VeDialog title={selectedDay ? paymentDate(selectedDay.date) : 'Day transactions'} description="Recorded transactions and anticipated expenses for this date." open={Boolean(selectedDay)} onClose={() => setSelectedDay(null)}>
        <h3>Expected expenses</h3>
        <DataTable rows={selectedDay?.planned || []} empty="No expenses forecast for this day." columns={[{ key: 'category', label: 'Category', cell: (row) => row.category }, { key: 'purpose', label: 'What we expect to pay', cell: (row) => row.purpose }, { key: 'account', label: 'Fund account', cell: (row) => accountChip(row.account) }, { key: 'balance', label: 'Current balance', cell: (row) => { const account = model.bankAccounts.find((item) => accountCode(item) === row.account); return account?.reportedBalance == null && account?.openingBalance == null ? '—' : displayMoney(account?.reportedBalance ?? account?.openingBalance, row.currency) } }, { key: 'amount', label: 'Estimated cost', cell: (row) => displayMoney(row.amount, row.currency) }]} />
        <h3>Recorded transactions</h3>
        <DataTable rows={selectedDay?.rows || []} empty="No transactions recorded for this date." columns={[{ key: 'reference', label: 'Transaction ID', cell: (row) => row.reference || row.description }, { key: 'category', label: 'Category', cell: (row) => row.category || '—' }, { key: 'account', label: 'Account', cell: accountCell }, { key: 'flow', label: 'Flow', cell: (row) => flow(row) }, { key: 'amount', label: 'Amount', cell: displayedAmount }, { key: 'edit', label: 'Edit', cell: (row) => <button type="button" className="ve-pencil-button" aria-label={`Edit ${row.reference || 'transaction'}`} title="Edit transaction" onClick={() => openCalendarRow(row)}><NavIcon name="edit" /></button> }]} />
      </VeDialog>
      <VeDialog title={`Edit ${selectedTxn?.source === 'Bank' ? 'fund transaction' : selectedTxn?.source?.toLowerCase() || 'transaction'}`} description="Update the posted time, amount, account, category, family and slot. Transfer legs are saved together; order and expense records keep their original flow." open={Boolean(selectedTxn)} onClose={() => setSelectedTxn(null)}><form className="ve-action-form" onSubmit={async (event) => { event.preventDefault(); setSavingEdit(true); setEditError(''); const formData = new FormData(event.currentTarget); const values = Object.fromEntries(formData); values.products = formData.getAll('products'); try { if (selectedTxn.bankId) { if (previewActions) await previewActions.fundDetails(selectedTxn.bankId, values, model.bankAccounts); else await updateFundTransaction(token, selectedTxn.bankId, values, model.bankAccounts) } else { const id = selectedTxn.id.replace(/^(order|expense)-/, ''); if (previewActions) await previewActions.sourceDetails(selectedTxn.source, id, values, model.bankAccounts); else await updateSourceTransaction(token, selectedTxn.source, id, values, model.bankAccounts) } await onCreated(); setSelectedTxn(null) } catch (cause) { setEditError(cause.message) } finally { setSavingEdit(false) } }}><FundTransactionFields key={selectedTxn?.id || 'empty'} model={model} lockedDirection={selectedTxn?.source !== 'Bank'} initial={selectedTxn ? (() => { const transfer = selectedTxn.transferGroup ? bankMovements.filter((row) => row.transferGroup === selectedTxn.transferGroup) : []; const debit = transfer.find((row) => row.category === 'internal_transfer_out') || selectedTxn; const credit = transfer.find((row) => row.category === 'transfer_in'); const fee = transfer.find((row) => row.category === 'Transaction fees'); return { direction: transfer.length ? 'transfer' : selectedTxn.direction === 'in' ? 'income' : 'expense', accountId: debit.accountId, toAccountId: credit?.accountId || '', transferFee: fee?.amount || 0, feeAccountId: fee?.accountId || debit.accountId, amount: debit.amount, monthsPaid: selectedTxn.months, occurredAt: toLocalInput(selectedTxn.txnAt || `${selectedTxn.date}T12:00`), reference: selectedTxn.reference || selectedTxn.description, payer: selectedTxn.source === 'Bank' && selectedTxn.description !== selectedTxn.reference ? selectedTxn.description : model.customers.find((customer) => customer.id === selectedTxn.cid)?.name || '', payerCid: selectedTxn.customerId || selectedTxn.cid || '', dueAtPayment: selectedTxn.dueAtPayment || '', category: selectedTxn.category, familyAccountId: selectedTxn.familyAccountId, slot: selectedTxn.slot, fxRate: selectedTxn.fxRate, fxQuotedAt: selectedTxn.fxQuotedAt, fxEvidence: selectedTxn.fxEvidence } })() : {}} /><div className="ve-action-submit"><button type="button" className="btn btn-ghost" onClick={() => setSelectedTxn(null)}>Cancel</button><button className="btn btn-primary" type="submit" disabled={savingEdit}>{savingEdit ? 'Saving…' : 'Save changes'}</button></div></form>{editError && <p className="ve-form-error" role="alert">{editError}</p>}</VeDialog>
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

let lastVeSnapshot = null

export default function VeWorkspace({ token = '', model = null, today, loadWorkspace, previewActions = null }) {
  const clock = today || todayIso()
  const [remote, setRemote] = useState(() => lastVeSnapshot?.token === token ? lastVeSnapshot.data : null)
  const [remoteToken, setRemoteToken] = useState(() => lastVeSnapshot?.token === token ? token : '')
  const [failureToken, setFailureToken] = useState('')
  const refresh = useCallback(async () => {
    if (!token || model != null) return
    const run = loadWorkspace || ((accessToken) => fetchVeWorkspace({ token: accessToken, today: clock, env: import.meta.env }))
    const next = await run(token)
    lastVeSnapshot = { token, data: next, at: Date.now() }
    setRemote(next); setRemoteToken(token); setFailureToken('')
  }, [token, model, loadWorkspace, clock])
  useEffect(() => {
    if (model != null || !token) return undefined
    let cancelled = false
    const run = loadWorkspace || ((accessToken) => fetchVeWorkspace({ token: accessToken, today: clock, env: import.meta.env, onPartial: (partial) => { if (!cancelled) { setRemote(partial); setRemoteToken(token) } } }))
    if (lastVeSnapshot?.token === token && Date.now() - lastVeSnapshot.at < 30000) return undefined
    run(token).then((next) => {
      if (!cancelled) { lastVeSnapshot = { token, data: next, at: Date.now() }; setRemote(next); setRemoteToken(token) }
    }).catch(() => { if (!cancelled) setFailureToken(token) })
    return () => { cancelled = true }
  }, [model, token, clock, loadWorkspace])
  const loaded = token && remoteToken === token ? remote : null
  const failed = Boolean(token) && failureToken === token && !loaded
  const view = model || loaded || (failed ? buildWorkspace(emptySources('error'), clock) : (!token ? buildWorkspace(emptySources('signed-out'), clock) : null))
  if (!view) return <VeFormat><div className="wrap biz ve-pages"><p className="empty" role="status">{COPY.loading}</p><PageFooter /></div></VeFormat>
  return <VeFormat><VePages view={view} token={token} onCreated={refresh} previewActions={previewActions} /></VeFormat>
}

const VE_PAGE_HEADINGS = [
  ['Overview', 'A snapshot of VE accounts, customers, cash and performance for the selected period.'],
  ['Customers', 'See customer products, family slots and lifetime value. Open a product or status to update it.'],
  ['Family accounts', 'Each product has its own family ID, even when one owner and email host several products. LTV totals recorded income linked to all of that owner’s family IDs. Open a row to edit that product’s account.'],
  ['Funds', 'Review transactions or switch to the calendar for daily totals and monthly payment allocations.'],
  ['Fund accounts', 'Compare account activity, income, expenses and cash within each currency.'],
  ['Budgets', 'Compare category budgets with recorded spending.'],
  ['Marketing', 'Review campaigns and schedule posts for VE.'],
]

function VePageHeader({ title, description, action, onAction }) {
  return <header className="ve-page-header"><div><h1>{title}</h1><p>{description}</p></div>{action && <button type="button" className="btn btn-primary" onClick={onAction}>{action}</button>}</header>
}

function VePages({ view, token, onCreated, previewActions }) {
  const [tab, setTab] = useState(() => readTabIndex('vhpms-ve-tab', 7))
  const [addOpen, setAddOpen] = useState(false)
  const actions = { 1: 'Add customer', 2: 'Add family account', 3: 'Add transaction', 4: 'Add fund account', 5: 'Add budget', 6: 'Add planned post' }
  const closeAdd = () => setAddOpen(false)
  const heading = (index) => <VePageHeader title={VE_PAGE_HEADINGS[index][0]} description={VE_PAGE_HEADINGS[index][1]} action={token ? actions[index] : null} onAction={() => setAddOpen(true)} />
  return (
    <div className="wrap biz ve-pages">
      <SlideTabs label="VE sections" tabs={['Overview', 'Customers', 'Family Accounts', 'Funds', 'Fund Accounts', { label: 'Budgets', icon: 'calculator' }, 'Marketing']} index={tab} onIndex={(next) => { saveTabIndex('vhpms-ve-tab', next); setTab(next); closeAdd() }} slidingIndicator>
        <div>{heading(0)}{previewActions?.exportRecords && <button type="button" className="btn btn-ghost ve-preview-export" onClick={previewActions.exportRecords}>Download preview records · JSON</button>}<Overview model={view} /></div>
        <div>{heading(1)}<AddCustomer token={token} model={view} onCreated={onCreated} open={tab === 1 && addOpen} onClose={closeAdd} previewActions={previewActions} /><Customers model={view} token={token} onCreated={onCreated} previewActions={previewActions} /></div>
        <div>{heading(2)}<AddFamilyAccount token={token} model={view} onCreated={onCreated} open={tab === 2 && addOpen} onClose={closeAdd} previewActions={previewActions} /><FamilyAccounts model={view} token={token} onCreated={onCreated} previewActions={previewActions} /></div>
        <div>{heading(3)}<AddFundTransaction token={token} model={view} onCreated={onCreated} open={tab === 3 && addOpen} onClose={closeAdd} previewActions={previewActions} /><Funds model={view} token={token} onCreated={onCreated} previewActions={previewActions} /></div>
        <div>{heading(4)}<Accounts model={view} token={token} onCreated={onCreated} open={tab === 4 && addOpen} onClose={closeAdd} previewActions={previewActions} /></div>
        <div>{heading(5)}<CategoryBudgets token={token} model={view} onCreated={onCreated} open={tab === 5 && addOpen} onClose={closeAdd} previewActions={previewActions} /><Budget model={view} /></div>
        <div>{heading(6)}<PlannedPosts token={token} model={view} onCreated={onCreated} open={tab === 6 && addOpen} onClose={closeAdd} previewActions={previewActions} /><Marketing model={view} /></div>
      </SlideTabs>
      <PageFooter />
    </div>
  )
}
