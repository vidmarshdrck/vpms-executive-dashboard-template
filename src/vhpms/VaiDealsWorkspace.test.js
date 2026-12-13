import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createRequire } from 'node:module'

const bundle = await build({
  stdin: { contents: "export { DealsPage } from './src/vhpms/VaiDealsWorkspace.jsx'", resolveDir: process.cwd() },
  bundle: true, write: false, platform: 'node', format: 'esm', jsx: 'automatic', packages: 'external', loader: { '.css': 'empty' },
})
const require = createRequire(import.meta.url)
const code = bundle.outputFiles[0].text.replace(/from "([^"]+)"/g, (_, name) => {
  if (name.startsWith('react') || name.startsWith('@supabase/') || name === 'lucide-react') return `from "file://${require.resolve(name)}"`
  return `from "${name}"`
})
const { DealsPage } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)

test('mobile deal cards retain statuses, currency and an owner-only edit control', () => {
  const deal = { id: 'deal-1', business_id: '33fdf7a5-cfae-4b2a-9b8c-22e4c5c44e25', client_name: 'Example company', deal_status: 'Closed won', delivery_status: 'Building', closed_amount: 25000, currency: 'ZMW', close_date: '2026-12-01', created_at: '2026-12-01' }
  const state = { deals: { access: 'ok', rows: [deal] }, pricing: { access: 'empty', rows: [] }, links: [], canWrite: true }
  const props = { state, token: 'test-token', refresh: async () => {}, view: 'deals' }
  const staff = renderToStaticMarkup(createElement(DealsPage, { ...props, owner: false }))
  assert.match(staff, /vai-mobile-card/)
  assert.match(staff, /Closed won/)
  assert.match(staff, /Building/)
  assert.match(staff, /ZMW 25,000\.00/)
  assert.doesNotMatch(staff, />Add deal</)
  const owner = renderToStaticMarkup(createElement(DealsPage, { ...props, owner: true }))
  assert.match(owner, />Add deal</)
})

test('denied access displays a message instead of a zero deal total', () => {
  const state = { deals: { access: 'blocked', rows: [], message: 'Deals are not visible to this account.' }, pricing: { access: 'blocked', rows: [] }, links: [], canWrite: false }
  const html = renderToStaticMarkup(createElement(DealsPage, { state, owner: false, token: 'staff', refresh: async () => {}, view: 'deals' }))
  assert.match(html, /Deals are not visible to this account/)
  assert.doesNotMatch(html, /0 deals/)
})
