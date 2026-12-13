// Fictional browser-local review. This entry point never contacts Supabase.
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import VaiDealsWorkspace from '../src/vhpms/VaiDealsWorkspace.jsx'
import { ReportingPeriodProvider, TimeframePopover } from '../src/vhpms/TimeframePopover.jsx'
import { emptyBooks } from '../src/vhpms/books.js'
import { adapterFor, buildAdapterModel } from '../src/vhpms/businessSources.js'
import { validateDeal, validatePricing } from '../src/vhpms/vaiDeals.js'
import seed from './vai-preview-seed.json'
import '../src/vhpms/theme.css'
import '../src/vhpms/vhpms.css'

const STORAGE_KEY = 'vhpms-vai-preview-records-v1'
const TODAY = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' })
const business = emptyBooks().businesses.find((row) => row.id === 'vai')
const sources = Object.fromEntries(adapterFor('vai').reads.map((read) => [read.key, { access: 'empty', rows: [], message: '' }]))
const businessModel = buildAdapterModel('vai', sources, TODAY)
try { if (sessionStorage.getItem('vhpms-business-vai-tab') == null) sessionStorage.setItem('vhpms-business-vai-tab', '4') } catch { /* storage may be unavailable */ }
function initialRecords() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (Array.isArray(saved?.deals) && Array.isArray(saved?.pricing)) return saved
  } catch { /* use seed */ }
  return { deals: seed.deals, pricing: seed.pricing }
}
export function Preview() {
  const [records, setRecords] = useState(initialRecords)
  useEffect(() => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(records)) } catch { /* storage may be unavailable */ } }, [records])
  const state = { deals: { access: records.deals.length ? 'ok' : 'empty', rows: records.deals }, pricing: { access: records.pricing.length ? 'ok' : 'empty', rows: records.pricing }, links: seed.links, canWrite: true }
  const actions = {
    businessModel,
    refresh: async () => {},
    async saveDeal(_token, input, options) {
      const validated = validateDeal(input, options.links)
      const now = new Date().toISOString()
      const existing = records.deals.find((row) => row.id === options.id)
      const row = { ...existing, ...validated, id: options.id || crypto.randomUUID(), created_at: existing?.created_at || now, updated_at: now }
      setRecords((current) => ({ ...current, deals: options.id ? current.deals.map((deal) => deal.id === options.id ? row : deal) : [row, ...current.deals] }))
    },
    async savePricing(_token, input) {
      const row = validatePricing(input)
      setRecords((current) => ({ ...current, pricing: [...current.pricing.filter((item) => item.tier !== row.tier), row] }))
    },
  }
  const reset = () => setRecords({ deals: seed.deals, pricing: seed.pricing })
  return <ReportingPeriodProvider userId="vai-github-preview" today={TODAY}>
    <div className="wrap" style={{ paddingTop: 24 }}><strong>VAI GitHub preview</strong><p>Fictional records. Changes are saved in this browser only; they do not update Supabase.</p><div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}><TimeframePopover pageTitle="VAI deals" today={TODAY} /><button className="btn btn-ghost" type="button" onClick={reset}>Reset example data</button></div></div>
    <VaiDealsWorkspace business={business} token="preview" user={{ username: 'shadrickvidmar' }} previewState={state} previewActions={actions} />
  </ReportingPeriodProvider>
}
createRoot(document.getElementById('root')).render(<Preview />)
