export function readTabIndex(key, count, storage = globalThis.sessionStorage) {
  try {
    const raw = storage?.getItem(key)
    if (raw == null || raw === '') return 0
    const index = Number(raw)
    return Number.isInteger(index) && index >= 0 && index < count ? index : 0
  } catch { return 0 }
}

export function saveTabIndex(key, index, storage = globalThis.sessionStorage) {
  try { storage?.setItem(key, String(index)) } catch { /* browser storage unavailable */ }
}
