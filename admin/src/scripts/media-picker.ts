import { trAdmin } from '../lib/i18n'
import { apiListMedia, mediaBytesUrl, type MediaLibraryItem } from '../lib/api-client'
import { actionButton, el } from '../lib/dom'

export interface MediaPickerOptions {
  kind?: 'all' | 'image' | 'video'
  title?: string
}

declare global {
  interface Window {
    openMediaPicker?: typeof openMediaPicker
  }
}

let activeClose: (() => void) | null = null
let mediaPickerInstance = 0

function thumbnail(item: MediaLibraryItem): HTMLElement {
  const frame = el('div', { className: 'media-picker-thumb' })
  if (item.kind === 'video') {
    const video = el('video', {
      className: 'media-picker-video',
      attrs: { muted: '', playsinline: '', preload: 'metadata', poster: mediaBytesUrl(item.id, 'poster-640') },
    })
    video.muted = true
    video.playsInline = true
    video.src = mediaBytesUrl(item.id)
    frame.append(video)
  } else {
    const image = el('img', { className: 'media-picker-image', attrs: { loading: 'lazy', alt: '' } })
    const fallback = mediaBytesUrl(item.id)
    image.src = mediaBytesUrl(item.id, 'image-640')
    image.addEventListener('error', () => {
      if (image.src.endsWith(fallback)) return
      image.src = fallback
    })
    frame.append(image)
  }
  return frame
}

/**
 * Opens an accessible media chooser and resolves the selected asset id.
 * Exposed globally as `window.openMediaPicker` for other admin editors.
 */
export function openMediaPicker(options: MediaPickerOptions = {}): Promise<string | null> {
  if (activeClose) activeClose()
  const kind = options.kind ?? 'image'
  const formerFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null

  return new Promise<string | null>((resolve) => {
    let settled = false
    let items: MediaLibraryItem[] = []
    let nextCursor: string | null = null
    let loading = false
    let requestId = 0
    let searchTimer = 0
    const titleId = `media-picker-title-${++mediaPickerInstance}`
    const previousBodyOverflow = document.body.style.overflow
    const previousDocumentOverflow = document.documentElement.style.overflow

    const grid = el('div', { className: 'media-picker-grid', attrs: { 'data-media-picker-grid': '' } })
    const status = el('p', {
      className: 'muted',
      text: trAdmin('Recherche d’images en cours…'),
      attrs: { 'data-media-picker-status': '', 'aria-live': 'polite' },
    })
    const search = el('input', {
      className: 'input',
      type: 'search',
      attrs: { placeholder: trAdmin('Rechercher un média'), 'aria-label': trAdmin('Rechercher un média') },
    })
    const closeButton = actionButton('Fermer', () => finish(null), 'button secondary small')

    const dialog = el('div', { className: 'media-picker-dialog', attrs: { role: 'dialog', 'aria-modal': 'true' } }, [
      el('div', { className: 'card-head' }, [
        el('h3', { text: options.title ?? trAdmin('Choisir un média'), attrs: { id: titleId } }),
        closeButton,
      ]),
      el('label', { className: 'field' }, [
        el('span', { className: 'field-label', text: 'Recherche' }),
        search,
      ]),
      status,
      grid,
    ])
    dialog.setAttribute('aria-labelledby', titleId)
    const backdrop = el('div', { className: 'media-picker-backdrop', attrs: { 'data-media-picker': '' } }, [dialog])
    const backgroundState = new Map<HTMLElement, { inert: boolean; ariaHidden: string | null }>()

    const setBackgroundModalState = (modalOpen: boolean) => {
      if (modalOpen) {
        for (const element of Array.from(document.body.children)) {
          if (!(element instanceof HTMLElement) || element === backdrop) continue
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

    const focusableInDialog = () => [...dialog.querySelectorAll<HTMLElement>(
      'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
    )].filter((element) => element.getClientRects().length > 0)

    function finish(id: string | null): void {
      if (settled) return
      settled = true
      window.clearTimeout(searchTimer)
      document.removeEventListener('keydown', onKeyDown)
      backdrop.remove()
      setBackgroundModalState(false)
      document.body.style.overflow = previousBodyOverflow
      document.documentElement.style.overflow = previousDocumentOverflow
      activeClose = null
      formerFocus?.focus()
      resolve(id)
    }

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault()
        finish(null)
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
    }

    async function load(reset: boolean): Promise<void> {
      if (settled || (loading && !reset)) return
      const request = ++requestId
      loading = true
      status.textContent = trAdmin('Recherche en cours…')
      try {
        const page = await apiListMedia({
          q: search.value.trim(),
          kind,
          status: 'all',
          sort: 'newest',
          limit: 24,
          cursor: reset ? '' : nextCursor ?? '',
        })
        if (settled || request !== requestId) return
        const visible = page.items.filter((item) => item.status !== 'archived' && !item.revokedAt)
        items = reset ? visible : [...items, ...visible.filter((item) => !items.some((old) => old.id === item.id))]
        nextCursor = page.nextCursor
        render()
        status.textContent = items.length ? `${items.length} média(s) disponible(s).` : trAdmin('Aucun média disponible.')
      } catch {
        if (settled || request !== requestId) return
        status.textContent = trAdmin('La médiathèque n’a pas pu être chargée.')
        grid.replaceChildren(el('p', { className: 'muted', text: trAdmin('Réessayez avec une autre recherche.') }))
      } finally {
        if (request === requestId) loading = false
      }
    }

    function render(): void {
      grid.replaceChildren()
      for (const item of items) {
        const button = actionButton(
          '',
          () => finish(item.id),
          'media-picker-option',
        )
        button.type = 'button'
        button.setAttribute('data-media-picker-select', item.id)
        button.append(
          thumbnail(item),
          el('strong', { className: 'media-picker-title', text: item.title || item.id }),
          el('span', {
            className: 'list-row-meta',
            text: `${item.kind === 'video' ? trAdmin('Vidéo') : 'Image'} · ${item.width ?? '?'} × ${item.height ?? '?'}`,
          }),
        )
        grid.append(button)
      }
      if (nextCursor) {
        grid.append(
          actionButton(trAdmin('Afficher plus de médias'), () => void load(false), 'button secondary small'),
        )
      }
    }

    search.addEventListener('input', () => {
      window.clearTimeout(searchTimer)
      searchTimer = window.setTimeout(() => void load(true), 250)
    })
    backdrop.addEventListener('pointerdown', (event) => {
      if (event.target === backdrop) finish(null)
    })
    document.addEventListener('keydown', onKeyDown)

    activeClose = () => finish(null)
    document.body.append(backdrop)
    setBackgroundModalState(true)
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
    closeButton.focus()
    void load(true)
  })
}

if (typeof window !== 'undefined') {
  window.openMediaPicker = openMediaPicker
}
