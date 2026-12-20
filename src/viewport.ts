import './viewport.css'

const root = document.documentElement
const visual = window.visualViewport
const floating = '.viewport-float, .quick-task-install-menu-panel'
const update = '.quick-task-pwa-update'
const pixels = (value: number) => Math.max(0, value) + 'px'

// Keep the original anchor coordinates. Only shift the part outside the safe rect.
function fit(panel: HTMLElement) {
  if (!panel.getClientRects().length) return
  const css = getComputedStyle(root)
  const inset = (edge: string) => (parseFloat(css.getPropertyValue('--safe-' + edge)) || 0) + 6
  const top = (visual?.offsetTop ?? 0) + inset('top')
  const bottom = (visual?.offsetTop ?? 0) + (visual?.height ?? innerHeight) - inset('bottom')
  panel.style.translate = 'none'
  const box = panel.getBoundingClientRect()
  const x = Math.max(inset('left') - box.left, Math.min(0, root.clientWidth - inset('right') - box.right))
  const y = Math.max(top - box.top, Math.min(0, bottom - box.bottom))
  if (x || y) panel.style.translate = x + 'px ' + y + 'px'
}

function sync() {
  if (visual && visual.scale !== 1) return // let the user pan a zoomed document
  if (visual && visual.height > 0) {
    root.style.setProperty('--view-height', pixels(visual.height))
    root.style.setProperty('--view-top', pixels(visual.offsetTop))
    root.style.setProperty('--view-bottom', pixels(root.clientHeight - visual.height - visual.offsetTop))
  }
  document.querySelectorAll<HTMLElement>(floating).forEach(fit)
  const field = document.activeElement
  if (field instanceof HTMLElement && field.matches('input, textarea, [contenteditable=true]')) {
    const box = field.getBoundingClientRect()
    const top = visual?.offsetTop ?? 0
    if (box.top < top || box.bottom > top + (visual?.height ?? innerHeight))
      field.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
}

let frame = 0
function schedule() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(sync)
}
window.addEventListener('resize', schedule)
visual?.addEventListener('resize', schedule)
visual?.addEventListener('scroll', schedule)
sync()

// Menus mounted through portals can change size after being opened.
if (typeof ResizeObserver !== 'undefined') {
  const selector = floating + ', ' + update
  const sizes = new ResizeObserver(entries => {
    for (const { target } of entries) {
      if (!(target instanceof HTMLElement)) continue
      if (target.matches(update)) root.style.setProperty('--update-height', pixels(target.offsetHeight))
      else if (!visual || visual.scale === 1) fit(target)
    }
  })
  function observe(el: Element, added: boolean) {
    if (added) sizes.observe(el)
    else {
      sizes.unobserve(el)
      if (el.matches(update)) root.style.removeProperty('--update-height')
    }
  }
  function track(node: Node, added: boolean) {
    if (!(node instanceof Element)) return
    if (node.matches(selector)) observe(node, added)
    if (node.childElementCount) node.querySelectorAll(selector).forEach(el => observe(el, added))
  }
  track(root, true)
  new MutationObserver(records => {
    for (const record of records) {
      record.removedNodes.forEach(node => track(node, false))
      record.addedNodes.forEach(node => track(node, true))
    }
  }).observe(root, { childList: true, subtree: true })
}
