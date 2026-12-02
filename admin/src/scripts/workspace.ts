import { trAdmin } from '../lib/i18n'
const toggle = document.querySelector<HTMLButtonElement>('[data-nav-toggle]')
const scrim = document.querySelector<HTMLElement>('[data-nav-close]')
const sidebar = document.getElementById('admin-sidebar')
const content = document.querySelector<HTMLElement>('.content-shell')
const desktop = window.matchMedia('(min-width: 1024px)')

function setNavOpen(open: boolean, restoreFocus = true): void {
  open = open && !desktop.matches
  document.body.classList.toggle('nav-open', open)
  const openLabel = toggle?.dataset.openLabel || trAdmin('Ouvrir le menu')
  const closeLabel = toggle?.dataset.closeLabel || trAdmin('Fermer le menu')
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

// Shortcuts keep long editing pages navigable without hiding unsaved fields.
const sectionNav = document.querySelector<HTMLElement>('[data-section-navigation]')
const sections = Array.from(document.querySelectorAll<HTMLElement>('main section.card[aria-labelledby]'))
  .filter((section) => !section.closest('.menu-workspace'))
if (sectionNav && sections.length >= 3 && !['overview', 'menu'].includes(document.body.dataset.adminPage ?? '')) {
  for (const section of sections) {
    const heading = document.getElementById(section.getAttribute('aria-labelledby') ?? '')
    if (!heading) continue
    const link = document.createElement('a')
    link.href = `#${heading.id}`
    link.textContent = heading.textContent
    sectionNav.append(link)
  }
  sectionNav.hidden = false
  const links = Array.from(sectionNav.querySelectorAll('a'))
  const markCurrent = (id: string) => {
    for (const link of links) {
      if (link.hash === `#${id}`) link.setAttribute('aria-current', 'location')
      else link.removeAttribute('aria-current')
    }
  }
  sectionNav.addEventListener('click', (event) => {
    const link = (event.target as HTMLElement).closest('a')
    if (link) markCurrent(link.hash.slice(1))
  })
  const observer = new IntersectionObserver((entries) => {
    const visible = entries.find((entry) => entry.isIntersecting)
    if (visible) markCurrent(visible.target.getAttribute('aria-labelledby') ?? '')
  }, { rootMargin: '-110px 0px -55% 0px' })
  sections.forEach((section) => observer.observe(section))
}

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-admin-ui-locale]')) {
  button.addEventListener('click', () => {
    const nextLocale = button.dataset.adminUiLocale
    if (!nextLocale || nextLocale === document.documentElement.dataset.adminLocale) return
    document.cookie = `admin_ui_locale=${encodeURIComponent(nextLocale)}; path=/; max-age=31536000; samesite=lax`
    window.location.reload()
  })
}
