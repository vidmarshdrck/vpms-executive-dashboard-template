import { useEffect, useRef, useState } from 'react'
import { addFundTransaction, updateCustomerContact } from './veOperations.js'
import './barnabasAssistant.css'

const ENDPOINT = '/vhpms/assistant/api/propose'

function fieldLabel(key) {
  return ({ customer_id: 'Customer ID', account_id: 'Fund account', to_account_id: 'Destination account', occurred_at: 'Transaction time', months_paid: 'Months covered', payer_name: 'Customer', reference: 'Transaction ID' })[key] || key.replaceAll('_', ' ')
}

export default function BarnabasAssistant({ token, model, onCreated }) {
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [proposal, setProposal] = useState(null)
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const recognizer = useRef(null)
  useEffect(() => () => recognizer.current?.stop(), [])
  if (!token || model.preview) return null

  async function prepare(event) {
    event.preventDefault()
    if (busy || !message.trim()) return
    setBusy(true); setReply(''); setProposal(null)
    try {
      const context = {
        customers: model.customers.map(({ id, name }) => ({ id, name })),
        accounts: model.bankAccounts.map(({ id, label, currency }) => ({ id, name: label, currency })),
        products: model.products.map(({ name }) => ({ name })),
      }
      const response = await fetch(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ message, context }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error === 'sign_in_required' ? 'Your session expired. Sign in again.' : 'Barnabas could not prepare this change. Try again.')
      if (body.proposal?.type === 'question') setReply(body.proposal.message)
      else setProposal(body.proposal)
    } catch (error) { setReply(error.message) } finally { setBusy(false) }
  }

  function voiceNote() {
    if (listening) { recognizer.current?.stop(); return }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) { setReply('Voice input is unavailable in this browser. Type your request instead.'); return }
    const speech = new Recognition()
    recognizer.current = speech
    speech.lang = 'en-ZM'
    speech.interimResults = false
    speech.continuous = true
    speech.onresult = (event) => {
      const words = [...event.results].slice(event.resultIndex).map((result) => result[0]?.transcript || '').join(' ').trim()
      if (words) { setMessage((current) => `${current.trim()} ${words}`.trim()); setProposal(null) }
    }
    speech.onerror = (event) => setReply(event.error === 'not-allowed' ? 'Allow microphone and speech recognition access in your browser.' : 'Voice recognition stopped. You can type or try again.')
    speech.onend = () => setListening(false)
    try { speech.start(); setListening(true); setReply('Listening. Stop when you finish, then review the transcript.') } catch { setReply('Could not start voice recognition. Check browser permissions.') }
  }

  async function confirm() {
    if (!proposal || busy) return
    setBusy(true); setReply('')
    try {
      if (proposal.type === 'customer_update') {
        const customer = model.customers.find((row) => row.id === proposal.customer_id)
        if (!customer) throw new Error('That customer is no longer in the dashboard. Refresh and try again.')
        await updateCustomerContact(token, customer.id, { name: customer.name, nickname: customer.nickname, phone: customer.phone, email: customer.email, ...proposal.changes })
      } else if (proposal.type === 'transaction_create') {
        await addFundTransaction(token, proposal.values, model.bankAccounts)
      } else throw new Error('This action is not supported.')
      await onCreated()
      setProposal(null); setMessage(''); setReply('Saved to Supabase. The dashboard has refreshed.')
    } catch (error) { setReply(error.message) } finally { setBusy(false) }
  }

  const target = proposal?.type === 'customer_update' ? model.customers.find((row) => row.id === proposal.customer_id) : null
  const details = proposal?.type === 'customer_update' ? proposal.changes : proposal?.type === 'transaction_create' ? proposal.values : null
  return <div className="ve-barnabas">
    {open && <section className="ve-barnabas-panel" role="dialog" aria-label="Barnabas VE assistant">
      <header><div className="ve-barnabas-avatar" aria-hidden="true">👨🏾‍💼</div><div><strong>Barnabas</strong><small>VE assistant</small></div><button type="button" aria-label="Close Barnabas" onClick={() => setOpen(false)}>×</button></header>
      <div className="ve-barnabas-body"><p>Tell me what to update. I’ll show the exact change before it is saved.</p>
        <form onSubmit={prepare}><label htmlFor="ve-barnabas-message">Message or voice note transcript</label><textarea id="ve-barnabas-message" value={message} onChange={(event) => { setMessage(event.target.value); setProposal(null) }} rows="3" maxLength="2000" placeholder="e.g. Change V012 phone to +260… or record MTN income K200…" /><div className="ve-barnabas-actions"><button type="button" onClick={voiceNote} aria-pressed={listening}>{listening ? 'Stop voice note' : '🎙 Voice note'}</button><button type="submit" disabled={busy || !message.trim()}>{busy ? 'Preparing…' : 'Review request'}</button></div></form>
        {reply && <p className="ve-barnabas-reply" role="status">{reply}</p>}
        {details && <div className="ve-barnabas-proposal"><h3>{proposal.type === 'customer_update' ? `Update ${target?.name || proposal.customer_id}` : 'Record transaction'}</h3><dl>{Object.entries(details).map(([key, value]) => <div key={key}><dt>{fieldLabel(key)}</dt><dd>{String(value)}</dd></div>)}</dl><div className="ve-barnabas-actions"><button type="button" onClick={() => setProposal(null)}>Cancel</button><button type="button" onClick={confirm} disabled={busy}>{busy ? 'Saving…' : 'Confirm and save'}</button></div></div>}
      </div>
    </section>}
    <button type="button" className="ve-barnabas-head" aria-label={open ? 'Close Barnabas assistant' : 'Open Barnabas assistant'} aria-expanded={open} onClick={() => setOpen((current) => !current)}><span aria-hidden="true">👨🏾‍💼</span></button>
  </div>
}
