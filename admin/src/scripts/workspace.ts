const toggle = document.querySelector<HTMLButtonElement>('[data-nav-toggle]')
const scrim = document.querySelector<HTMLElement>('[data-nav-close]')
const sidebar = document.getElementById('admin-sidebar')
const content = document.querySelector<HTMLElement>('.content-shell')
const desktop = window.matchMedia('(min-width: 1024px)')

function setNavOpen(open: boolean, restoreFocus = true): void {
  open = open && !desktop.matches
  document.body.classList.toggle('nav-open', open)
  const openLabel = toggle?.dataset.openLabel || 'Open navigation menu'
  const closeLabel = toggle?.dataset.closeLabel || 'Close navigation'
  toggle?.setAttribute('aria-expanded', String(open))
  toggle?.setAttribute('aria-label', open ? closeLabel : openLabel)
  if (scrim) scrim.hidden = !open
  if (sidebar) sidebar.inert = !desktop.matches && !open
  if (content) content.inert = open
  if (open) sidebar?.querySelector<HTMLElement>('.nav-link[aria-current="page"]')?.focus()
  else if (restoreFocus && !desktop.matches) toggle?.focus()
}
toggle?.addEventListener('click', () => setNavOpen(!document.body.classList.contains('nav-open')))
scrim?.addEventListener('click', () => setNavOpen(false))
document.querySelector('[data-sidebar-close]')?.addEventListener('click', () => setNavOpen(false))
document.addEventListener('keydown', (event) => {
  if (!document.body.classList.contains('nav-open')) return
  if (event.key === 'Escape') { event.preventDefault(); setNavOpen(false) }
  if (event.key !== 'Tab') return
  const focusable = Array.from(sidebar?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)') ?? [])
    .filter((element) => element.getClientRects().length > 0)
  const first = focusable[0]
  const last = focusable.at(-1)
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
})
desktop.addEventListener('change', () => setNavOpen(false, false))
setNavOpen(false, false)
