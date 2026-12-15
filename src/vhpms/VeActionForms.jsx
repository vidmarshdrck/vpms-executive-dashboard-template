import { useEffect, useState } from 'react'
import { addBudget, addCustomer, addFamilyAccount, addFundTransaction, addPlannedPost, loadBudgets, signedPostMediaUrl } from './veOperations.js'
import VeDialog from './VeDialog.jsx'
import { toLocalInput } from './veLocalTime.js'
import { matchCustomerPayment } from './veCustomerPayments.js'
import { findOwnerByNameOrEmail } from './veOwnerMatch.js'
import { familyDisplayId } from './veFamilyIds.js'
import { formatDisplayDate } from './workspaceCharts.js'
import { comboAmount, recentUnclaimedExpense, recentUnclaimedIncome } from './vePreviewRules.js'
import { availableFamilySlots } from './veFamilyMembership.js'

export function TransactionPicker({ model, value, onChange, onMissing, kind = 'income', customerId = '' }) {
  const [open, setOpen] = useState(false)
  const transactions = kind === 'expense' ? recentUnclaimedExpense(model.bankTransactions, model.accounts, model.today) : recentUnclaimedIncome(model.bankTransactions, model.customers, model.today, 30, customerId)
  const matches = transactions.filter((row) => String(row.reference).toLowerCase().includes(String(value || '').trim().toLowerCase())).slice(0, 12)
  const exact = transactions.some((row) => String(row.reference).toLowerCase() === String(value || '').trim().toLowerCase())
  return <div className="ve-transaction-picker"><input name="transaction_id" role="combobox" aria-expanded={open} aria-autocomplete="list" value={value} onFocus={() => setOpen(true)} onChange={(event) => { onChange(event.target.value); setOpen(true) }} onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }} autoComplete="off" required placeholder="Type or paste a recent transaction ID" />{open && <div className="ve-transaction-options" role="listbox">{matches.map((row) => <button type="button" role="option" aria-selected={String(value) === String(row.reference)} key={row.id} onClick={() => { onChange(row.reference); setOpen(false) }}><strong>{row.reference}</strong><span>{formatDisplayDate(row.date)} · K {Math.abs(Number(row.amount)).toFixed(2)}</span></button>)}{value && !exact && onMissing && <button type="button" onClick={() => { setOpen(false); onMissing(value) }}>Create {kind} transaction “{value}”</button>}{!matches.length && !onMissing && <span className="ve-option-empty">No recent unclaimed {kind} matches this ID.</span>}</div>}</div>
}

export function PaymentFamilyFields({ model, products }) {
  const [choices, setChoices] = useState({})
  return <div className="ve-payment-families ve-action-wide">{products.map((product) => {
    const families = model.accounts.filter((account) => account.plan === product && availableFamilySlots(account).length)
    const family = families.find((account) => account.id === choices[product])
    return <div key={product} className="ve-payment-family-row"><strong>{product}</strong><label>Family account<select name={`family_${product}`} required value={choices[product] || ''} onChange={(event) => setChoices((current) => ({ ...current, [product]: event.target.value }))}><option value="">Choose available family</option>{families.map((account) => <option key={account.id} value={account.id}>{familyDisplayId(account.id)} · {account.owner}</option>)}</select></label><label>Available slot<select key={family?.id || 'none'} name={`slot_${product}`} required disabled={!family} defaultValue=""><option value="">Choose slot</option>{family && availableFamilySlots(family).map((slot) => <option key={slot} value={slot}>Slot {slot}</option>)}</select></label></div>
  })}</div>
}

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

export function AddCustomer({ token, model, onCreated, open, onClose, previewActions, initialPayment = null }) {
  const [selectedProducts, setSelectedProducts] = useState(initialPayment?.products || [])
  const [paymentStatus, setPaymentStatus] = useState(initialPayment?.products?.length ? 'PAID' : 'LEAD')
  const [reference, setReference] = useState(initialPayment?.reference || '')
  if (!token) return null
  let match = null
  let matchError = ''
  if (reference.trim()) { try { match = matchCustomerPayment(reference, model.bankTransactions, model.customers) } catch (cause) { matchError = cause.message } }
  return <ActionForm title="Customer" description="Save contact details as a lead. If a selected product has been paid for, link its transaction ID from Funds; the due date will be calculated from the payment date." open={open} onClose={() => { setSelectedProducts([]); setPaymentStatus('LEAD'); setReference(''); onClose() }} onSave={async (values) => { if (previewActions) await previewActions.customer(values); else await addCustomer(token, values); await onCreated(); setSelectedProducts([]); setPaymentStatus('LEAD'); setReference('') }}>
    <label>Name<input name="name" defaultValue={initialPayment?.name || ''} required /></label><label>Nickname<input name="nickname" /></label><label>Phone number<input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="e.g. +260 97 123 4567" /></label><label>Email address<input name="email" type="email" placeholder="name@gmail.com" /></label>
    <fieldset className="ve-product-choices ve-action-wide"><legend>Products of interest · optional</legend>{model.products.filter((item) => item.active).map((item) => <label key={item.id}><input type="checkbox" name="products" value={item.name} checked={selectedProducts.includes(item.name)} onChange={(event) => setSelectedProducts((current) => event.target.checked ? [...current, item.name] : current.filter((name) => name !== item.name))} />{item.name}</label>)}</fieldset>
    {selectedProducts.length > 0 && <><label>Payment status<select name="payment_status" value={paymentStatus} onChange={(event) => { setPaymentStatus(event.target.value); setReference('') }}><option value="LEAD">Not paid · lead</option><option value="PAID">Payment received</option></select></label>{paymentStatus === 'PAID' && <label>Transaction ID from Funds<TransactionPicker model={model} value={reference} onChange={setReference} /></label>}{paymentStatus === 'PAID' && reference.trim() && <p className={`ve-action-note ve-action-wide${matchError ? ' ve-form-error' : ''}`} role="status">{matchError || `Matched payment ${formatDisplayDate(match.date)} · ${match.amount}. Due date: ${formatDisplayDate(match.dueDate)}.`}</p>}{paymentStatus === 'PAID' && match && <PaymentFamilyFields model={model} products={selectedProducts} />}</>}
  </ActionForm>
}

export function CompleteLead({ customer, model, onClose, onCreated, previewActions }) {
  const [reference, setReference] = useState('')
  const products = String(customer?.products || '').split(',').map((item) => item.trim()).filter((item) => item && item !== 'None')
  const [error, setError] = useState('')
  let match = null
  if (reference.trim()) { try { match = matchCustomerPayment(reference, model.bankTransactions, model.customers) } catch { /* show verification after selection */ } }
  return <VeDialog title={`Connect lead · ${customer?.name || ''}`} description="Match recent unclaimed income, then choose the family and slot for each product." open={Boolean(customer)} onClose={onClose}><form className="ve-action-form" onSubmit={async (event) => { event.preventDefault(); setError(''); try { await previewActions.completeLead(customer.id, Object.fromEntries(new FormData(event.currentTarget))); await onCreated(); onClose() } catch (cause) { setError(cause.message) } }}><label className="ve-action-wide">Transaction ID from Funds<TransactionPicker model={model} value={reference} onChange={setReference} /></label>{match && <><p className="ve-action-note ve-action-wide">Verified {formatDisplayDate(match.date)} · K {match.amount.toFixed(2)} · renewal {formatDisplayDate(match.dueDate)}</p><PaymentFamilyFields model={model} products={products} /></>}<div className="ve-action-submit"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={!match}>Save and connect</button></div></form>{error && <p className="ve-form-error" role="alert">{error}</p>}</VeDialog>
}

export function AddFamilyAccount({ token, model, onCreated, open, onClose, previewActions }) {
  const [ownerName, setOwnerName] = useState('')
  const [ownerEmail, setOwnerEmail] = useState('')
  if (!token) return null
  const owner = findOwnerByNameOrEmail(model.accountAgents, ownerName, ownerEmail)
  return <ActionForm title="Family account" open={open} onClose={() => { setOwnerName(''); setOwnerEmail(''); onClose() }} onSave={async (values) => { if (previewActions) await previewActions.family(values); else await addFamilyAccount(token, values); await onCreated() }}>
    <label className="ve-action-wide">Owner name<input name="owner_name" list="ve-owner-names" required autoComplete="off" value={ownerName} onChange={(event) => { const name = event.target.value; setOwnerName(name); setOwnerEmail(findOwnerByNameOrEmail(model.accountAgents, name, '')?.email || '') }} placeholder="Start typing an owner name" /><datalist id="ve-owner-names">{(model.accountAgents || []).map((item) => <option key={item.id} value={item.name} />)}</datalist></label>
    {ownerName.trim() && <p className="ve-action-note" role="status">{owner ? `Add another product for ${owner.name}. This product gets its own F family ID.` : `Create new owner “${ownerName.trim()}” with the contact details below.`}</p>}
    <label>Owner phone<input key={owner?.id || 'new'} name="owner_phone" type="tel" defaultValue={owner?.phone || ''} /></label>
    <label>Owner email<input name="email" type="email" value={ownerEmail} onChange={(event) => setOwnerEmail(event.target.value)} placeholder="name@gmail.com" /></label>
    <label>Product<select name="product" required><option value="">Choose product</option>{model.products.filter((item) => item.active).map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}</select></label>
    <label>Due date<input name="due_date" type="date" defaultValue={model.today} /></label>
    <label>Slots<input name="slots_total" type="number" min="1" max="5" step="1" defaultValue="5" required /></label>
  </ActionForm>
}

export function FundTransactionFields({ model, initial = {}, lockedDirection = false }) {
  const [direction, setDirection] = useState(initial.direction || 'income')
  const initialProducts = initial.products || String(initial.category || '').split(/\s+\+\s+/).filter((name) => model.products.some((item) => item.name === name))
  const [selectedProducts, setSelectedProducts] = useState(initialProducts)
  const [months, setMonths] = useState(initial.monthsPaid ?? 2)
  const [amount, setAmount] = useState(initial.amount ?? (initialProducts.length ? comboAmount(model.products, initialProducts, initial.monthsPaid ?? 2).amount : ''))
  const [payer, setPayer] = useState(initial.payer || '')
  const [payerId, setPayerId] = useState(initial.payerCid || '')
  const [payerOpen, setPayerOpen] = useState(false)
  const [category, setCategory] = useState(initial.category || (initial.direction === 'expense' ? 'Subscriptions' : model.products.find((item) => item.active)?.name || 'Other income'))
  const [otherOpen, setOtherOpen] = useState(false)
  const [expenseDetail, setExpenseDetail] = useState(initial.expenseDetail || '')
  const [accountId, setAccountId] = useState(initial.accountId || '')
  const [toId, setToId] = useState(initial.toAccountId || '')
  const [feeAccountId, setFeeAccountId] = useState(initial.feeAccountId || '')
  const [familyId, setFamilyId] = useState(initial.familyAccountId || '')
  const [categoryOpen, setCategoryOpen] = useState(false)
  const eligibleAccounts = lockedDirection ? model.bankAccounts.filter((item) => item.currency === 'ZMW') : model.bankAccounts
  const account = eligibleAccounts.find((item) => item.id === accountId)
  const to = model.bankAccounts.find((item) => item.id === toId)
  const family = model.accounts.find((item) => item.id === familyId)
  const products = model.products.filter((item) => item.active).map((item) => item.name)
  const expenseCategories = [...new Set(['Subscriptions', 'Advertising', 'Boost post', 'Airtime', 'Transaction fees', 'Affiliates commission', 'Commission', 'Managed Account', 'Loan', 'Equipment', 'ZRA Tax', 'Refund', 'AI subscriptions', ...products, ...model.expenses.map((item) => item.category), initial.category, ...model.bankTransactions.map((item) => item.category).filter((item) => item && !/^(sales|transferring|internal_transfer_out|transfer_in)$/i.test(item))].filter(Boolean))]
  const incomeCategories = [...new Set([...products, 'Other income', initial.category].filter(Boolean))]
  const slots = family ? Array.from({ length: Math.min(Number(family.slotsTotal) || 5, 5) }, (_, index) => index + 1).filter((slot) => !(family.members || []).some((member) => member.slot === slot) || slot === Number(initial.slot)) : []
  const accountSelect = <select name="account_id" value={accountId} onChange={(event) => setAccountId(event.target.value)} required><option value="">Choose account</option>{eligibleAccounts.map((item) => <option key={item.id} value={item.id}>{(/usd account/i.test(item.label) ? 'FCB' : item.label)} · {item.currency}</option>)}</select>
  const categorySelect = <select key={direction} name="category" value={category} onChange={(event) => { const next = event.target.value; setCategory(next); setFamilyId(''); if (direction === 'expense' && next === 'Other') setOtherOpen(true) }} required>{(direction === 'income' ? incomeCategories : expenseCategories).map((item) => <option key={item} value={item}>{item}</option>)}{direction === 'expense' && <option value="Other">Other</option>}</select>
  const updateProducts = (name, checked) => {
    const next = checked ? [...selectedProducts, name] : selectedProducts.filter((item) => item !== name)
    setSelectedProducts(next)
    setCategory(next[0] || 'Other income')
    setAmount(next.length ? comboAmount(model.products, next, months).amount : '')
  }
  const discount = direction === 'income' ? comboAmount(model.products, selectedProducts, months).discount : 0
  const incomeCategory = <div className="ve-category-picker"><input type="hidden" name="category" value={selectedProducts[0] || 'Other income'} readOnly /><span className="ve-field-title">From · category</span><button type="button" className="ve-category-trigger" aria-expanded={categoryOpen} onClick={() => setCategoryOpen((open) => !open)}>{selectedProducts.length ? selectedProducts.join(' + ') : 'Other income'} <span aria-hidden="true">⌄</span></button>{categoryOpen && <div className="ve-category-options" role="group" aria-label="Products paid for">{model.products.filter((item) => item.active).map((item) => <label key={item.id}><input type="checkbox" name="products" value={item.name} checked={selectedProducts.includes(item.name)} onChange={(event) => updateProducts(item.name, event.target.checked)} />{item.name}</label>)}</div>}{!categoryOpen && selectedProducts.map((name) => <input key={name} type="hidden" name="products" value={name} readOnly />)}{discount > 0 && <small className="ve-combo-discount">K 20.00 combo discount applied</small>}</div>
  const needsQuote = direction === 'transfer' && account?.currency === 'ZMW' && to?.currency === 'USD'
  const provider = String(account?.bank || account?.label || '').toLowerCase()
  const matchingPayers = model.customers.filter((item) => item.name.toLowerCase() === payer.trim().toLowerCase())
  const resolvedPayerId = payerId || (matchingPayers.length === 1 ? matchingPayers[0].id : '')
  const payerDueDate = initial.dueAtPayment || model.customers.find((item) => item.id === resolvedPayerId)?.dueDate || ''
  const referenceHint = provider.includes('mtn') ? 'e.g. 1234567890 (MTN SMS format)' : provider.includes('airtel') ? 'e.g. AA123456.7890.A12345 (Airtel SMS format)' : 'Enter receipt ID, or Cash'
  return <>
    <div className="ve-flow-choice ve-action-wide" role="group" aria-label="Transaction flow">{['expense', 'income', 'transfer'].map((item) => <label key={item} className={direction === item ? 'is-selected' : ''}><input type="radio" name="direction" value={item} checked={direction === item} disabled={lockedDirection && direction !== item} onChange={() => { setDirection(item); setFamilyId(''); setCategoryOpen(false) }} />{item.charAt(0).toUpperCase() + item.slice(1)}</label>)}</div>
    {direction === 'income' ? <>{incomeCategory}<label>To · fund account{accountSelect}</label><div className="ve-payer-combobox ve-action-wide"><input type="hidden" name="payer_cid" value={resolvedPayerId} readOnly /><input type="hidden" name="payer_due_date" value={/^\d{4}-\d{2}-\d{2}$/.test(payerDueDate) ? payerDueDate : ''} readOnly /><label htmlFor="ve-payer-name">Customer name</label><input id="ve-payer-name" name="payer_name" role="combobox" aria-expanded={payerOpen} aria-controls="ve-payer-options" aria-autocomplete="list" value={payer} onFocus={() => setPayerOpen(true)} onChange={(event) => { setPayer(event.target.value); setPayerId(''); setPayerOpen(true) }} onKeyDown={(event) => { if (event.key === 'Escape') setPayerOpen(false) }} autoComplete="off" required={!initial.reference} placeholder="Start typing a customer name" />{payerOpen && <div id="ve-payer-options" className="ve-payer-options" role="listbox">{model.customers.filter((item) => item.name.toLowerCase().includes(payer.toLowerCase())).slice(0, 12).map((item) => <button key={item.id} type="button" role="option" aria-selected={payer === item.name} onClick={() => { setPayer(item.name); setPayerId(item.id); setPayerOpen(false) }}>{item.name}</button>)}{payer.trim() && !model.customers.some((item) => item.name.toLowerCase() === payer.trim().toLowerCase()) && <button type="button" role="option" aria-selected="false" onClick={() => setPayerOpen(false)}>Create new customer “{payer.trim()}”</button>}</div>}</div></> : <><label>From · fund account{accountSelect}</label><label>To · {direction === 'expense' ? 'category' : 'fund account'}{direction === 'expense' ? categorySelect : <select name="to_account_id" value={toId} onChange={(event) => setToId(event.target.value)} required><option value="">Choose destination</option>{model.bankAccounts.filter((item) => item.id !== accountId).map((item) => <option key={item.id} value={item.id}>{(/usd account/i.test(item.label) ? 'FCB' : item.label)} · {item.currency}</option>)}</select>}</label></>}
    {direction === 'expense' && category === 'Other' && <><input type="hidden" name="expense_detail" value={expenseDetail} readOnly /><button type="button" className="btn btn-ghost ve-action-wide" onClick={() => setOtherOpen(true)}>{expenseDetail || 'Describe this expense'}</button>{otherOpen && <div className="ve-expense-overlay" role="presentation"><div className="ve-expense-panel" role="dialog" aria-modal="true" aria-label="Describe other expense" onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setOtherOpen(false) } }}><h3>What are you paying for?</h3><input aria-label="Expense detail" value={expenseDetail} onChange={(event) => setExpenseDetail(event.target.value)} autoFocus placeholder="e.g. Meta advertisement" /><div className="ve-action-submit"><button type="button" className="btn btn-ghost" onClick={() => { setCategory('Subscriptions'); setOtherOpen(false) }}>Cancel</button><button type="button" className="btn btn-primary" disabled={!expenseDetail.trim()} onClick={() => setOtherOpen(false)}>Use description</button></div></div></div>}</>}
    {direction === 'transfer' && <><label>Transaction fee<input name="transfer_fee" type="number" min="0" step="0.01" defaultValue={initial.transferFee ?? 0} required /></label><label>Fee charged to<select name="fee_account_id" value={feeAccountId || accountId} onChange={(event) => setFeeAccountId(event.target.value)}><option value={accountId}>Source account</option>{toId && <option value={toId}>Destination account</option>}</select></label></>}
    <label className="ve-action-wide"><span className="ve-transaction-label">Transaction ID <span className="ve-required">*</span></span><input name="reference" required defaultValue={initial.reference || ''} placeholder={referenceHint} /></label>
    <div className="ve-action-triplet ve-action-wide"><label>Amount {account?.currency || ''}<input name="amount" type="number" min="0.01" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>{direction !== 'transfer' && <label>Months covered<input name="months_paid" type="number" min="1" max="36" step="1" required value={months} onChange={(event) => { const next = event.target.value; setMonths(next); if (direction === 'income' && selectedProducts.length) setAmount(comboAmount(model.products, selectedProducts, next).amount) }} /></label>}<label>Transaction time<input name="occurred_at" type="datetime-local" required defaultValue={initial.occurredAt || toLocalInput()} /></label></div>
    {direction !== 'transfer' && (direction === 'income' ? selectedProducts.length > 0 : products.includes(category)) && <><label>Family account<select name="family_account_id" value={familyId} onChange={(event) => setFamilyId(event.target.value)}><option value="">General · no family account</option>{model.accounts.map((item) => <option key={item.id} value={item.id}>{familyDisplayId(item.id)} · {item.owner} · {item.plan}</option>)}</select></label>
    {direction === 'income' && <label>Available slot<select name="slot_no" defaultValue={initial.slot || ''} disabled={!familyId}><option value="">No slot</option>{slots.map((slot) => <option key={slot} value={slot}>Slot {slot}</option>)}</select></label>}</>}
    {needsQuote && <><label>FCB USD sell rate · ZMW per USD<input name="fx_rate" type="number" min="0.0001" step="0.0001" required defaultValue={initial.fxRate || ''} /></label><label>FCB quote time<input name="fx_quoted_at" type="datetime-local" required defaultValue={toLocalInput(initial.fxQuotedAt)} /></label><label className="ve-action-wide">FCB quote or receipt reference<input name="fx_evidence" required defaultValue={initial.fxEvidence || ''} /></label></>}
  </>
}

export function AddFundTransaction({ token, model, onCreated, open, onClose, previewActions, initial = null }) {
  const [newCustomer, setNewCustomer] = useState(null)
  if (!token) return null
  return <><ActionForm title="Fund transaction" description="Enter the details below and confirm the transaction. This records a bank ledger movement; customer orders and supplier expenses stay in their VE records." open={open} onClose={onClose} onSave={async (values) => { if (previewActions) await previewActions.fund(values, model.bankAccounts); else await addFundTransaction(token, values, model.bankAccounts); await onCreated(); if (values.direction === 'income' && values.payer_name?.trim() && !model.customers.some((item) => item.name.toLowerCase() === values.payer_name.trim().toLowerCase())) setNewCustomer({ name: values.payer_name.trim(), products: values.products || [], reference: values.reference }) }}><FundTransactionFields key={`${String(open)}-${initial?.reference || ''}`} model={model} initial={initial || {}} /></ActionForm>{newCustomer && <AddCustomer key={newCustomer.reference} token={token} model={model} onCreated={onCreated} open onClose={() => setNewCustomer(null)} previewActions={previewActions} initialPayment={newCustomer} />}</>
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
    </ActionForm>}<section className="card ve-planned-posts"><div className="card-head"><h2>Planned stories and reels</h2></div><div className="card-body">{model.posts.filter((post) => post.status === 'Scheduled').length ? <ul className="ve-entry-list">{model.posts.filter((post) => post.status === 'Scheduled').map((post) => <li key={post.id}><strong>{post.post}</strong><span>{post.format || 'Post'} · {post.channel} · {formatDisplayDate(post.scheduledAt || post.date)}</span>{token && post.mediaPath && <MediaLink token={token} path={post.mediaPath} />}</li>)}</ul> : <p className="empty">No planned posts recorded.</p>}</div></section></>
}
