import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'

export default function VaiDialog({ title, description, open, onClose, children }) {
  const titleId = useId()
  const panelRef = useRef(null)
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose }, [onClose])
  useEffect(() => {
    if (!open) return undefined
    const opener = document.activeElement
    const panel = panelRef.current
    panel?.querySelector('input,select,textarea,button')?.focus()
    function onKey(event) {
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); return }
      if (event.key !== 'Tab' || !panel) return
      const items = [...panel.querySelectorAll('button,input,select,textarea,[href]')].filter((item) => !item.disabled)
      if (!items.length) return
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1).focus() }
      if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0].focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.() }
  }, [open])
  if (!open) return null
  const modal = <div className="vh-modal vai-dialog"><button className="vh-modal-backdrop" type="button" aria-label="Close dialog" onClick={onClose} /><section ref={panelRef} className="card vh-modal-panel" role="dialog" aria-modal="true" aria-labelledby={titleId}><div className="card-head"><div><h2 id={titleId}>{title}</h2>{description && <p className="stat-desc">{description}</p>}</div></div><div className="card-body">{children}</div></section></div>
  return createPortal(modal, document.querySelector('.vh-app') || document.body)
}
