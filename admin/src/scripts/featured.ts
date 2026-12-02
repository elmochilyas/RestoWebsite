import {
  apiGet,
  apiMutate,
  formatMad,
  showPageError,
  type AdminFeaturedState,
} from '../lib/api-client'
import { el, statusBanner } from '../lib/dom'
import { getActiveAdminDict } from '../lib/i18n'

function required<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error(`Élément introuvable: ${selector}`)
  return node
}

const statusRoot = required<HTMLElement>('[data-featured-status]')
const listRoot = required<HTMLElement>('[data-featured-list]')
const counterRoot = required<HTMLElement>('[data-featured-counter]')
const saveButton = required<HTMLButtonElement>('[data-featured-save]')
const reloadButton = required<HTMLButtonElement>('[data-featured-reload]')

let state: AdminFeaturedState | null = null
let saving = false
let loading = false

function setStatus(message: string, tone: 'info' | 'success' | 'error' = 'info'): void {
  statusRoot.replaceChildren(statusBanner(message, tone))
}

function selectedIds(): string[] {
  const checked = listRoot.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked')
  return Array.from(checked, (input) => input.value)
}

function updateCounter(): void {
  const dict = getActiveAdminDict()
  const count = selectedIds().length
  counterRoot.textContent = dict.featuredPage.selectedFormat(count)
  saveButton.disabled = saving || loading || !state || count !== 4
  reloadButton.disabled = saving || loading
}

async function load(): Promise<void> {
  const dict = getActiveAdminDict()
  if (loading) return
  loading = true
  updateCounter()
  setStatus(dict.featuredPage.loadingMsg)
  try {
    state = await apiGet<AdminFeaturedState>('/api/featured')
    render(state)
    setStatus(dict.featuredPage.loadedMsg)
  } catch (error) {
    state = null
    showPageError(error, statusRoot, () => void load())
  } finally {
    loading = false
    updateCounter()
  }
}

function render(data: AdminFeaturedState): void {
  const dict = getActiveAdminDict()
  listRoot.replaceChildren()
  const selected = new Set(data.selectedIds)
  const sorted = [...data.candidates].sort((left, right) => {
    const leftSelected = selected.has(left.id) ? 0 : 1
    const rightSelected = selected.has(right.id) ? 0 : 1
    return leftSelected - rightSelected || (leftSelected === 0
      ? data.selectedIds.indexOf(left.id) - data.selectedIds.indexOf(right.id)
      : left.name.localeCompare(right.name, dict.locale))
  })

  for (const candidate of sorted) {
    const input = el('input', { type: 'checkbox' })
    input.value = candidate.id
    input.checked = candidate.eligible && selected.has(candidate.id)
    input.disabled = !candidate.eligible
    input.addEventListener('change', updateCounter)

    listRoot.append(
      el('label', { className: `featured-option ${candidate.eligible ? '' : 'is-disabled'}` }, [
        input,
        el('span', { className: 'featured-option-main' }, [
          el('strong', { text: candidate.name }),
          el('span', {
            className: 'list-row-meta',
            text: `${candidate.categoryName} · ${candidate.priceMadMinor !== null ? formatMad(candidate.priceMadMinor) : dict.common.priceToCheck}`,
          }),
          candidate.reason ? el('span', { className: 'field-hint', text: candidate.reason }) : null,
        ]),
      ]),
    )
  }
  updateCounter()
}

saveButton.addEventListener('click', () => {
  const dict = getActiveAdminDict()
  const ids = selectedIds()
  if (saving || loading || !state || ids.length !== 4) return
  saving = true
  updateCounter()
  setStatus(dict.featuredPage.savingMsg)
  void apiMutate<AdminFeaturedState>('POST', '/api/featured', {
    itemIds: ids,
  })
    .then((next) => {
      state = next
      render(next)
      setStatus(dict.featuredPage.successMsg, 'success')
    })
    .catch((error) => {
      showPageError(error, statusRoot, () => void load())
      setStatus(dict.featuredPage.errorMsg, 'error')
    })
    .finally(() => {
      saving = false
      updateCounter()
    })
})

reloadButton.addEventListener('click', () => void load())
void load()
