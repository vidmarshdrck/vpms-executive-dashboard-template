export function nextCustomerId(rows) {
  const used = new Set((rows || []).map((row) => String(row.cid || '').toUpperCase()))
  for (let n = 1; n <= 999; n += 1) {
    const cid = `V${String(n).padStart(3, '0')}`
    if (!used.has(cid)) return cid
  }
  throw new Error('All V001–V999 customer IDs are in use.')
}
