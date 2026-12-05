import { useEffect, useId, useRef, useState } from 'react'
import { NavIcon, SECTION_ICONS } from './icons.jsx'
import { panelAccessibility } from './slideTabs.js'
import { readTabIndex, saveTabIndex } from './tabLocation.js'

function tabText(tab) {
  return typeof tab === 'string' ? tab : tab.label
}

export default function SlideTabs({ label, tabs, children, action = null, index: indexProp, onIndex, slidingIndicator = false, persistKey = '' }) {
  const [localIndex, setLocalIndex] = useState(() => persistKey ? readTabIndex(persistKey, tabs.length) : 0)
  const index = indexProp ?? localIndex
  function choose(next) {
    if (persistKey) saveTabIndex(persistKey, next)
    if (onIndex) onIndex(next)
    else setLocalIndex(next)
  }
  const uid = useId()
  const tabListRef = useRef(null)
  const [indicator, setIndicator] = useState(null)
  const panels = Array.isArray(children) ? children : [children]
  const count = tabs.length
  useEffect(() => {
    const selected = tabListRef.current?.querySelector('[aria-selected="true"]')
    selected?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [index])
  useEffect(() => {
    if (!slidingIndicator) return undefined
    const list = tabListRef.current
    const selected = list?.querySelector('[aria-selected="true"] span')
    if (!list || !selected) return undefined
    const measure = () => {
      const listRect = list.getBoundingClientRect()
      const textRect = selected.getBoundingClientRect()
      setIndicator({ left: textRect.left - listRect.left + list.scrollLeft, width: textRect.width })
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(list)
    observer?.observe(selected)
    window.addEventListener('resize', measure)
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure) }
  }, [index, slidingIndicator])
  return (
    <div className="slide-workspace">
      <div className={action ? 'slide-tabs-bar' : undefined}>
      <div className={`slide-tabs${slidingIndicator ? ' has-sliding-indicator' : ''}`} role="tablist" aria-label={label} ref={tabListRef}>
        {tabs.map((tab, tabIndex) => {
          const text = tabText(tab)
          const icon = (typeof tab === 'object' && tab.icon) || SECTION_ICONS[text]
          return (
            <button key={text} id={`${uid}-tab-${tabIndex}`} type="button" role="tab" aria-selected={tabIndex === index} aria-controls={`${uid}-panel-${tabIndex}`} className={tabIndex === index ? 'is-active' : ''} onClick={() => choose(tabIndex)}>
              {icon ? <NavIcon name={icon} /> : null}
              <span>{text}</span>
            </button>
          )
        })}
        {slidingIndicator && <span className="slide-tab-indicator" aria-hidden="true" style={{ width: indicator?.width || 0, transform: `translateX(${indicator?.left || 0}px)` }} />}
      </div>
      {action ? <div className="slide-tabs-action">{action}</div> : null}
      </div>
      <div className="slide-viewport">
        <div className="slide-track" style={{ width: `${count * 100}%`, transform: `translateX(-${(index * 100) / count}%)` }}>
          {panels.map((child, childIndex) => (
            <div className="slide-page" id={`${uid}-panel-${childIndex}`} key={tabText(tabs[childIndex])} style={{ width: `${100 / count}%` }} {...panelAccessibility(childIndex === index)}>{child}</div>
          ))}
        </div>
      </div>
    </div>
  )
}
