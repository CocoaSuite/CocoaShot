import { h, icon } from './dom'
import { tr } from '../i18n'
import { isDesktop } from '../native'

// iPadOS can identify itself as Macintosh; touch capability is the reliable extra signal.
export const touchQuery = matchMedia('(max-width: 720px), (pointer: coarse)')
export const touchWorkspace = () => !isDesktop && (touchQuery.matches ||
  (navigator.maxTouchPoints > 1 && /iPad|Macintosh/.test(navigator.userAgent)))

/** CocoaCanvas-style edge panels: follow the finger, then snap by distance or velocity.
 * Only dedicated handles start a swipe, so sliders and layer reordering remain independent.
 */
export function floatingPanel(id: string, label: string, glyph: string, direction: -1 | 1, collapsed = false) {
  const panel = h('aside', { class: 'touch-panel ' + id, id: 'touch-' + id })
  const grip = h('button', { class: 'touch-grab', type: 'button', 'aria-label': tr('Hide') + ' ' + label }, h('span'))
  const content = h('div', { class: 'touch-panel-content' })
  const tab = h('button', { class: 'touch-tab ' + id, type: 'button', 'aria-label': label, 'aria-controls': panel.id }, icon(glyph), h('span', label))
  panel.append(grip, content)
  let suppress = 0
  const set = (hide: boolean) => {
    collapsed = hide
    panel.classList.toggle('collapsed', hide)
    panel.inert = hide
    panel.setAttribute('aria-hidden', String(hide))
    tab.hidden = !hide
    tab.setAttribute('aria-expanded', String(!hide))
    panel.dispatchEvent(new CustomEvent('panelvisibility', { detail: { collapsed: hide } }))
  }
  set(collapsed)
  function bind(el: HTMLElement, opening: boolean) {
    let drag: { id: number; x: number; y: number; width: number; offset: number; lastX: number; lastT: number; velocity: number; moved: boolean } | null = null
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary || drag) return
      const width = panel.offsetWidth + 24
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, width, offset: opening ? width : 0, lastX: e.clientX, lastT: e.timeStamp, velocity: 0, moved: false }
      el.setPointerCapture(e.pointerId)
    })
    el.addEventListener('pointermove', e => {
      const d = drag
      if (!d || d.id !== e.pointerId) return
      const dx = (e.clientX - d.x) * direction
      if (!d.moved && (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - d.y))) return
      d.moved = true
      d.offset = Math.max(0, Math.min(d.width, (opening ? d.width : 0) + dx))
      const dt = e.timeStamp - d.lastT
      if (dt > 0) d.velocity = (e.clientX - d.lastX) * direction / dt
      d.lastX = e.clientX; d.lastT = e.timeStamp
      panel.classList.add('dragging')
      panel.style.setProperty('--swipe-x', (d.offset * direction) + 'px')
    })
    const finish = (e: PointerEvent, cancel: boolean) => {
      const d = drag
      if (!d || d.id !== e.pointerId) return
      drag = null
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      if (!d.moved) return
      suppress = performance.now() + 350
      const v = e.timeStamp - d.lastT < 100 ? d.velocity : 0
      const hide = cancel ? collapsed : v > .35 ? true : v < -.35 ? false : d.offset > d.width * .4
      // Commit state before removing the live transform; CSS transitions from its last position.
      set(hide)
      panel.getBoundingClientRect()
      panel.classList.remove('dragging')
      panel.style.removeProperty('--swipe-x')
    }
    el.addEventListener('pointerup', e => finish(e, false))
    el.addEventListener('pointercancel', e => finish(e, true))
    el.addEventListener('lostpointercapture', e => finish(e, true))
    el.addEventListener('click', e => {
      if (performance.now() < suppress) { e.preventDefault(); e.stopPropagation(); return }
      set(!collapsed)
    })
  }
  bind(grip, false); bind(tab, true)
  return { panel, content, tab, set }
}
