import { setupGallery } from '../lib/gallery'
import { animateFlamePath, parseFlamePath } from '../lib/fire-motion'

function setupHeader() {
  const header = document.querySelector<HTMLElement>('[data-site-header]')
  if (!header || header.dataset.publicUiReady) return
  header.dataset.publicUiReady = 'true'

  const shell = document.querySelector<HTMLElement>('[data-header-shell]')
  const trigger = document.querySelector<HTMLButtonElement>('[data-menu-trigger]')
  const dialog = document.querySelector<HTMLElement>('[data-mobile-dialog]')
  const closeButtons = [...document.querySelectorAll<HTMLElement>('[data-menu-close]')]
  const dock = document.querySelector<HTMLElement>('[data-mobile-dock]')
  const hero = document.getElementById('hero')
  const footer = document.getElementById('site-footer')
  let lastFocus: HTMLElement | null = null
  const backgroundState = new Map<HTMLElement, { inert: boolean; ariaHidden: string | null }>()
  let heroVisible = Boolean(hero)
  let footerVisible = false

  const setBackgroundModalState = (modalOpen: boolean) => {
    if (modalOpen) {
      for (const element of Array.from(document.body.children)) {
        if (!(element instanceof HTMLElement) || element === dialog) continue
        backgroundState.set(element, { inert: element.inert, ariaHidden: element.getAttribute('aria-hidden') })
        element.inert = true
        element.setAttribute('aria-hidden', 'true')
      }
      return
    }
    for (const [element, state] of backgroundState) {
      element.inert = state.inert
      if (state.ariaHidden === null) element.removeAttribute('aria-hidden')
      else element.setAttribute('aria-hidden', state.ariaHidden)
    }
    backgroundState.clear()
  }

  const focusableInDialog = () => [...(dialog?.querySelectorAll<HTMLElement>(
    'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
  ) ?? [])].filter((element) => element.getClientRects().length > 0)

  const syncScroll = () => shell?.classList.toggle('is-scrolled', window.scrollY > 20)
  const syncDock = () => {
    const mobile = window.matchMedia('(max-width: 1023px)').matches
    dock?.toggleAttribute('hidden', !(mobile && !heroVisible && !footerVisible && dialog?.hasAttribute('hidden')))
  }
  const closeMenu = (restoreFocus = true) => {
    if (!dialog || dialog.hasAttribute('hidden')) return
    dialog.setAttribute('hidden', '')
    trigger?.setAttribute('aria-expanded', 'false')
    setBackgroundModalState(false)
    document.documentElement.style.overflow = ''
    document.body.style.overflow = ''
    syncDock()
    if (restoreFocus && lastFocus instanceof HTMLElement) lastFocus.focus()
  }
  const openMenu = () => {
    if (!dialog) return
    lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialog.removeAttribute('hidden')
    trigger?.setAttribute('aria-expanded', 'true')
    setBackgroundModalState(true)
    document.documentElement.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    syncDock()
    dialog.querySelector<HTMLElement>('button, a')?.focus()
  }

  trigger?.addEventListener('click', openMenu)
  closeButtons.forEach((button) => button.addEventListener('click', () => closeMenu(button.tagName === 'A' ? false : true)))
  document.addEventListener('keydown', (event) => {
    if (!dialog || dialog.hasAttribute('hidden')) return
    if (event.key === 'Escape') {
      event.preventDefault()
      closeMenu()
      return
    }
    if (event.key !== 'Tab') return
    const focusable = focusableInDialog()
    if (!focusable.length) {
      event.preventDefault()
      return
    }
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (!dialog.contains(document.activeElement)) {
      event.preventDefault()
      first.focus()
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  })
  document.addEventListener('click', (event) => {
    const target = event.target
    if (target instanceof Element && target.closest('[data-menu-link]')) closeMenu(false)
  })
  window.addEventListener('scroll', syncScroll, { passive: true })
  window.addEventListener('resize', syncDock, { passive: true })
  syncScroll()

  if (hero) new IntersectionObserver(([entry]) => { heroVisible = Boolean(entry?.isIntersecting); syncDock() }, { threshold: 0.15 }).observe(hero)
  if (footer) new IntersectionObserver(([entry]) => { footerVisible = Boolean(entry?.isIntersecting); syncDock() }, { rootMargin: '0px 0px 80px 0px' }).observe(footer)

  if (location.pathname === '/' || location.pathname === '/en' || location.pathname === '/ar') {
    const sectionLinks = [...document.querySelectorAll<HTMLElement>('[data-section-id]')]
    const sections = sectionLinks
      .map((link) => document.getElementById(link.getAttribute('data-section-id') || ''))
      .filter((section): section is HTMLElement => section instanceof HTMLElement)
    if (sections.length) {
      const sectionObserver = new IntersectionObserver((entries) => {
        const visible = entries.find((entry) => entry.isIntersecting)
        if (!visible) return
        sectionLinks.forEach((link) => link.toggleAttribute('aria-current', link.getAttribute('data-section-id') === (visible.target as HTMLElement).id))
      }, { rootMargin: '-20% 0px -60% 0px' })
      sections.forEach((section) => sectionObserver.observe(section))
    }
  }
}

function setupFlavorCarousel() {
  const track = document.getElementById('flavor-carousel-track')
  const prev = document.querySelector<HTMLButtonElement>('#flavor-prev-btn')
  const next = document.querySelector<HTMLButtonElement>('#flavor-next-btn')
  const position = document.getElementById('flavor-position')
  const dots = document.querySelectorAll<HTMLButtonElement>('.flavor-carousel-dot')
  const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-flavor-card]'))
  if (!track || !prev || !next || !position || !cards.length || track.dataset.ready) return
  track.dataset.ready = 'true'
  let current = 0
  const sync = () => {
    const trackRect = track.getBoundingClientRect()
    const rtl = getComputedStyle(track).direction === 'rtl'
    current = cards.reduce((nearest, card, index) =>
      Math.abs((rtl ? card.getBoundingClientRect().right - trackRect.right : card.getBoundingClientRect().left - trackRect.left)) <
      Math.abs((rtl ? cards[nearest].getBoundingClientRect().right - trackRect.right : cards[nearest].getBoundingClientRect().left - trackRect.left)) ? index : nearest, 0)
    dots.forEach((dot, index) => dot.setAttribute('aria-current', String(index === current)))
    position.textContent = `${current + 1} / ${cards.length}`
    prev.disabled = current === 0
    next.disabled = current === cards.length - 1
  }
  const go = (index: number) => {
    const card = cards[Math.max(0, Math.min(cards.length - 1, index))]
    card.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'nearest',
      inline: 'start',
    })
  }
  prev.addEventListener('click', () => go(current - 1))
  next.addEventListener('click', () => go(current + 1))
  dots.forEach((dot, index) => dot.addEventListener('click', () => go(index)))
  track.addEventListener('scroll', sync, { passive: true })
  track.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    go(event.key === 'Home' ? 0 : event.key === 'End' ? cards.length - 1 : current + (event.key === 'ArrowRight' ? 1 : -1))
  })
  new ResizeObserver(sync).observe(track)
  sync()
}

function setupReviews() {
  const collection = document.querySelector<HTMLElement>('[data-reviews-collection]')
  if (!collection || collection.dataset.publicUiReady) return
  collection.dataset.publicUiReady = 'true'
  const track = collection.querySelector<HTMLElement>('.reviews-track')
  if (!track) return
  const cards = Array.from(track.querySelectorAll<HTMLElement>('.review-ticket'))
  const controls = collection.querySelector<HTMLElement>('[data-review-controls]')
  const previous = collection.querySelector<HTMLButtonElement>('[data-review-prev]')
  const next = collection.querySelector<HTMLButtonElement>('[data-review-next]')
  const position = collection.querySelector<HTMLElement>('[data-review-position]')
  if (!controls || !previous || !next || !position || !cards.length) return
  let active = 0
  const sync = () => {
    const trackRect = track.getBoundingClientRect()
    const rtl = getComputedStyle(track).direction === 'rtl'
    active = cards.reduce((nearest, card, index) =>
      Math.abs((rtl ? card.getBoundingClientRect().right - trackRect.right : card.getBoundingClientRect().left - trackRect.left)) <
      Math.abs((rtl ? cards[nearest].getBoundingClientRect().right - trackRect.right : cards[nearest].getBoundingClientRect().left - trackRect.left)) ? index : nearest, 0)
    position.textContent = `${active + 1} / ${cards.length}`
    previous.disabled = active === 0
    next.disabled = active === cards.length - 1
  }
  const go = (direction: number) => {
    const card = cards[Math.max(0, Math.min(cards.length - 1, active + direction))]
    card.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'nearest',
      inline: 'start',
    })
  }
  controls.hidden = false
  previous.addEventListener('click', () => go(-1))
  next.addEventListener('click', () => go(1))
  track.addEventListener('scroll', sync, { passive: true })
  track.addEventListener('keydown', (event) => {
    if (event.target !== track || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    go(event.key === 'ArrowRight' ? 1 : -1)
  })
  new ResizeObserver(sync).observe(track)
  sync()
}

function setupVisitHours() {
  if (!document.querySelector('#visit [data-opening-day]')) return
  const highlightVisitDay = () => {
    const today = new Intl.DateTimeFormat('en-US', {
      weekday: 'long', timeZone: 'Africa/Casablanca',
    }).format(new Date()).toLowerCase()
    document.querySelectorAll<HTMLElement>('#visit [data-opening-day]').forEach((row) => {
      const isToday = row.dataset.openingDay === today
      row.toggleAttribute('data-today', isToday)
      const label = row.querySelector<HTMLElement>('[data-today-label]')
      if (label) label.hidden = !isToday
    })
  }
  highlightVisitDay()
  window.setInterval(highlightVisitDay, 60_000)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) highlightVisitDay()
  })
}

function setupStickyCategoryNav() {
  const nav = document.getElementById('category-nav')
  const sentinel = document.getElementById('category-sentinel')
  if (!nav || !sentinel || nav.dataset.publicUiReady) return
  nav.dataset.publicUiReady = 'true'

  const updateStickyState = () => {
    const threshold = window.innerWidth < 640 ? 68 : 76
    const isStuck = sentinel.getBoundingClientRect().top <= threshold
    nav.classList.toggle('is-stuck', isStuck)
    document.body.classList.toggle('category-stuck', isStuck)
  }
  window.addEventListener('scroll', updateStickyState, { passive: true })
  window.addEventListener('resize', updateStickyState, { passive: true })
  window.addEventListener('pagehide', () => document.body.classList.remove('category-stuck'))
  updateStickyState()

  const links = nav.querySelectorAll<HTMLAnchorElement>('.category-link')
  const sections = Array.from(links)
    .map((link) => {
      const id = link.getAttribute('data-category-id')
      return id ? document.getElementById(id) : null
    })
    .filter((section): section is HTMLElement => section instanceof HTMLElement)
  const updateActiveCategory = () => {
    const scrollY = window.scrollY
    let activeId = ''
    for (let index = sections.length - 1; index >= 0; index -= 1) {
      if (sections[index].offsetTop - 180 <= scrollY) {
        activeId = sections[index].id
        break
      }
    }
    links.forEach((link) => {
      const isActive = link.getAttribute('data-category-id') === activeId
      const badge = link.querySelector<HTMLElement>('.category-badge')
      const label = link.querySelector<HTMLElement>('.category-label')
      if (!badge || !label) return
      if (isActive && nav.classList.contains('is-stuck')) {
        badge.classList.add('ring-2', 'ring-peri-red', 'scale-105')
        label.classList.add('text-mustard')
        label.classList.remove('text-cream/90')
        const track = document.getElementById('category-options-track')
        if (track && track.scrollWidth > track.clientWidth) {
          const trackRect = track.getBoundingClientRect()
          const linkRect = link.getBoundingClientRect()
          if (linkRect.left < trackRect.left + 20 || linkRect.right > trackRect.right - 20) {
            link.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
          }
        }
      } else {
        badge.classList.remove('ring-2', 'ring-peri-red', 'scale-105')
        label.classList.remove('text-mustard')
        label.classList.add('text-cream/90')
      }
    })
  }
  window.addEventListener('scroll', updateActiveCategory, { passive: true })
  updateActiveCategory()
}

function setupFireMotion() {
  if (customElements.get('footer-fire')) return
  customElements.define('footer-fire', class extends HTMLElement {
    private stopAnimation?: () => void

    connectedCallback() {
      this.stopAnimation?.()
      this.stopAnimation = animateFire(this)
    }

    disconnectedCallback() {
      this.stopAnimation?.()
      this.stopAnimation = undefined
    }
  })
}

function animateFire(root: HTMLElement) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const artwork = Array.from(root.querySelectorAll<SVGSVGElement>('.fire-art'), (svg) => ({
    svg,
    width: svg.viewBox.baseVal.width,
    paths: Array.from(svg.querySelectorAll<SVGPathElement>('.fire-body > path'), (element) => {
      const original = element.getAttribute('d') ?? ''
      return { element, original, contour: parseFlamePath(original) }
    }),
  }))
  let active: (typeof artwork)[number] | undefined
  let visible = false
  let pageActive = true
  let frame: number | null = null
  let lastTime: number | null = null
  let elapsed = 0
  const listeners = new AbortController()
  const stop = () => {
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
    lastTime = null
  }
  const render = (now: number) => {
    frame = null
    if (!active || !visible || !pageActive || document.hidden || reducedMotion.matches) return
    if (lastTime !== null) elapsed += Math.min((now - lastTime) / 1000, 0.05)
    lastTime = now
    for (const { element, contour } of active.paths) element.setAttribute('d', animateFlamePath(contour, active.width, elapsed))
    frame = requestAnimationFrame(render)
  }
  const syncMotion = () => {
    const running = Boolean(active && visible && pageActive && !document.hidden && !reducedMotion.matches)
    root.dataset.fireMotion = reducedMotion.matches ? 'reduced' : running ? 'running' : 'paused'
    if (reducedMotion.matches) {
      for (const { paths } of artwork) for (const { element, original } of paths) element.setAttribute('d', original)
    }
    if (running && frame === null) frame = requestAnimationFrame(render)
    else if (!running) stop()
  }
  const selectArtwork = () => {
    active = artwork.find(({ svg }) => getComputedStyle(svg).display !== 'none')
    syncMotion()
  }
  const intersection = new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting)
    syncMotion()
  })
  const resize = new ResizeObserver(selectArtwork)
  intersection.observe(root)
  resize.observe(root)
  reducedMotion.addEventListener('change', syncMotion, { signal: listeners.signal })
  document.addEventListener('visibilitychange', syncMotion, { signal: listeners.signal })
  window.addEventListener('pagehide', () => { pageActive = false; syncMotion() }, { signal: listeners.signal })
  window.addEventListener('pageshow', () => { pageActive = true; syncMotion() }, { signal: listeners.signal })
  selectArtwork()
  return () => {
    stop()
    intersection.disconnect()
    resize.disconnect()
    listeners.abort()
    for (const { paths } of artwork) for (const { element, original } of paths) element.setAttribute('d', original)
    delete root.dataset.fireMotion
  }
}

function initializePublicUi() {
  setupFireMotion()
  setupHeader()
  setupFlavorCarousel()
  setupReviews()
  setupVisitHours()
  setupStickyCategoryNav()
  document.querySelectorAll<HTMLElement>('[data-gallery]').forEach(setupGallery)
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializePublicUi, { once: true })
else initializePublicUi()
