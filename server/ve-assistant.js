import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const run = promisify(execFile)
const MAX_BODY = 60000

export function validateProposal(value, context) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid_proposal')
  if (value.type === 'question') {
    const message = String(value.message || '').trim().slice(0, 500)
    if (!message) throw new Error('invalid_question')
    return { type: 'question', message }
  }
  if (value.type === 'customer_update') {
    const id = String(value.customer_id || '')
    if (!context.customers.some((row) => row.id === id)) throw new Error('unknown_customer')
    const changes = value.changes
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new Error('invalid_changes')
    const allowed = ['name', 'nickname', 'phone', 'email']
    if (!Object.keys(changes).length || Object.keys(changes).some((key) => !allowed.includes(key) || typeof changes[key] !== 'string' || changes[key].length > 300)) throw new Error('invalid_changes')
    return { type: 'customer_update', customer_id: id, changes }
  }
  if (value.type === 'transaction_create') {
    const fields = value.values
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw new Error('invalid_transaction')
    const direction = String(fields.direction || '')
    const account = context.accounts.find((row) => row.id === String(fields.account_id || ''))
    const amount = Number(fields.amount)
    const reference = String(fields.reference || '').trim()
    const occurred = String(fields.occurred_at || '')
    if (!['income', 'expense', 'transfer'].includes(direction) || !account || !Number.isFinite(amount) || amount <= 0 || !reference || reference.length > 120 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(occurred)) throw new Error('invalid_transaction')
    if (direction === 'transfer') {
      if (!context.accounts.some((row) => row.id === String(fields.to_account_id || '') && row.id !== account.id)) throw new Error('invalid_destination')
    } else if (!String(fields.category || '').trim() || !Number.isInteger(Number(fields.months_paid)) || Number(fields.months_paid) < 1 || Number(fields.months_paid) > 36) throw new Error('invalid_transaction')
    const allowed = ['direction', 'account_id', 'to_account_id', 'amount', 'reference', 'occurred_at', 'category', 'months_paid', 'payer_name', 'payer_cid', 'family_account_id', 'slot_no', 'transfer_fee', 'fee_account_id', 'fx_rate', 'fx_quoted_at', 'fx_evidence']
    return { type: 'transaction_create', values: Object.fromEntries(allowed.filter((key) => fields[key] != null).map((key) => [key, fields[key]])) }
  }
  throw new Error('unsupported_request')
}

async function readJson(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_BODY) throw new Error('request_too_large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function cleanContext(value) {
  const input = value && typeof value === 'object' ? value : {}
  const rows = (key, limit, fields) => Array.isArray(input[key]) ? input[key].slice(0, limit).map((row) => Object.fromEntries(fields.map((field) => [field, String(row?.[field] || '').slice(0, 120)]))) : []
  return { customers: rows('customers', 1000, ['id', 'name']), accounts: rows('accounts', 30, ['id', 'name', 'currency']), products: rows('products', 30, ['name']) }
}

export async function interpretWithBarnabas(message, context, bin = process.env.HERMES_BIN || '/home/shadrickvidmar/.local/bin/hermes') {
  const prompt = `You are Barnabas, helping VE staff prepare one VPMS data edit. You cannot edit data yourself. Return exactly one JSON object and no markdown. Supported shapes: {"type":"customer_update","customer_id":"V001","changes":{"phone":"+260..."}} or {"type":"transaction_create","values":{"direction":"income|expense|transfer","account_id":"id","amount":200,"reference":"receipt","occurred_at":"YYYY-MM-DDTHH:mm","category":"product or expense","months_paid":2}}. For transfers add to_account_id. If any essential amount, receipt, account, or customer is missing or ambiguous, return {"type":"question","message":"ask for the missing detail"}. Never invent a transaction ID, amount, date, customer, or account. Keep all customer phone digits. Today is ${new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' })}. Available records: ${JSON.stringify(context)}. Staff request: ${JSON.stringify(message)}`
  const { stdout } = await run(bin, ['--safe-mode', '-t', 'web', '-z', prompt], { timeout: 60000, maxBuffer: 65536, cwd: '/tmp' })
  const raw = stdout.trim().replace(/^```(?:json)?\s*|\s*```$/g, '')
  return JSON.parse(raw)
}

export function createAssistantHandler({ authenticate, interpret }) {
  return async (request, response) => {
    const send = (status, body) => { response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); response.end(JSON.stringify(body)) }
    if (request.url === '/health') return send(200, { status: 'ready' })
    if (request.url !== '/api/propose' || request.method !== 'POST') return send(404, { error: 'not_found' })
    try {
      const token = /^Bearer (.+)$/i.exec(String(request.headers.authorization || ''))?.[1]
      if (!token || !await authenticate(token)) return send(401, { error: 'sign_in_required' })
      const body = await readJson(request)
      const message = String(body.message || '').trim()
      if (!message || message.length > 2000) return send(400, { error: 'message_required' })
      const context = cleanContext(body.context)
      const proposal = validateProposal(await interpret(message, context), context)
      return send(200, { proposal })
    } catch (error) {
      const code = String(error.message || '')
      return send(['invalid_proposal', 'invalid_question', 'invalid_changes', 'invalid_transaction', 'invalid_destination', 'unsupported_request', 'unknown_customer', 'request_too_large'].includes(code) ? 422 : 503, { error: code === 'request_too_large' ? code : 'could_not_prepare_change' })
    }
  }
}

function liveHandler(env) {
  const url = env.VITE_SUPABASE_URL
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY
  const authorized = new Set([env.VITE_VHPMS_ADMIN_EMAIL, ...String(env.VITE_VHPMS_USER_EMAILS || '').split(',').map((part) => part.split(':')[1])].filter(Boolean).map((email) => email.trim().toLowerCase()))
  const client = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }) : null
  return createAssistantHandler({
    authenticate: async (token) => { if (!client || !authorized.size) return false; const { data, error } = await client.auth.getUser(token); return !error && Boolean(data?.user?.email_confirmed_at) && authorized.has(String(data.user.email || '').toLowerCase()) },
    interpret: (message, context) => interpretWithBarnabas(message, context, env.HERMES_BIN),
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.VE_ASSISTANT_PORT || 8098)
  createServer({ requestTimeout: 70000, headersTimeout: 10000 }, liveHandler(process.env)).listen(port, '127.0.0.1', () => console.log(`VE assistant ready on loopback:${port}`))
}
