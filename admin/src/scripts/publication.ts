import {
  AdminApiError,
  apiGet,
  apiMutate,
  formatDate,
  showPageError,
  type AdminMenuPage,
  type DraftPreview,
  type PublicationCheck,
  type PublicationHistoryItem,
  type PublishResult,
  type RollbackResult,
} from '../lib/api-client'
import { el, publicationStateLabel, statusBanner } from '../lib/dom'
import { getActiveAdminDict, trAdmin } from '../lib/i18n'

function required<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error(`Élément introuvable: ${selector}`)
  return node
}

const statusRoot = required<HTMLElement>('[data-publication-status]')
const currentRoot = required<HTMLElement>('[data-publication-current]')
const checkRoot = required<HTMLElement>('[data-publication-check]')
const historyRoot = required<HTMLElement>('[data-publication-history]')
const notesInput = required<HTMLInputElement>('[data-publication-notes]')
const publishButton = required<HTMLButtonElement>('[data-publication-publish]')
const rollbackSelect = required<HTMLSelectElement>('[data-publication-rollback-version]')
const rollbackButton = required<HTMLButtonElement>('[data-publication-rollback]')
const reloadButton = required<HTMLButtonElement>('[data-publication-reload]')
const confirmDialog = required<HTMLDialogElement>('[data-publication-confirm]')
const confirmDetails = required<HTMLElement>('[data-publication-confirm-details]')
const confirmWarnings = required<HTMLElement>('[data-publication-confirm-warnings]')
const confirmPublishButton = required<HTMLButtonElement>('[data-publication-confirm-publish]')
const confirmCancelButton = required<HTMLButtonElement>('[data-publication-confirm-cancel]')

let currentVersion = 0
let nextVersion = 1
let latestCheck: PublicationCheck | null = null
let busy = false
let loading = false

function setStatus(message: string, tone: 'info' | 'success' | 'error' = 'info'): void {
  statusRoot.replaceChildren(statusBanner(message, tone))
}

function syncButtons(): void {
  publishButton.disabled = busy || loading || !latestCheck?.ok
  rollbackSelect.disabled = busy || loading || rollbackSelect.options.length <= 1
  rollbackButton.disabled = rollbackSelect.disabled || !rollbackSelect.value
  reloadButton.disabled = busy || loading
  confirmPublishButton.disabled = busy || loading || !latestCheck?.ok
  for (const button of [publishButton, rollbackButton, reloadButton]) {
    if (busy) button.setAttribute('aria-busy', 'true')
    else button.removeAttribute('aria-busy')
  }
}

function summaryItem(label: string, value: string, note?: string): HTMLElement {
  return el('div', { className: 'summary-item' }, [
    el('span', { className: 'summary-label', text: label }),
    el('strong', { className: 'summary-value', text: value }),
    note ? el('span', { className: 'summary-note', text: note }) : null,
  ])
}

function pendingSummary(check: PublicationCheck): string {
  const dict = getActiveAdminDict()
  const pending = check.pending ?? { total: 0, categories: 0, dishes: 0, variants: 0, featured: 0 }
  if (pending.total === 0) return dict.common.none
  const parts = [
    `${pending.categories} ${dict.locale === 'ar' ? 'فئات' : dict.locale === 'en' ? 'categories' : 'catégorie(s)'}`,
    `${pending.dishes} ${dict.locale === 'ar' ? 'أطباق' : dict.locale === 'en' ? 'dishes' : trAdmin('plat(s)')}`,
    `${pending.variants} ${dict.locale === 'ar' ? 'أسعار' : dict.locale === 'en' ? 'prices' : 'prix'}`,
    `${pending.featured} ${dict.locale === 'ar' ? 'أطباق مميزة' : dict.locale === 'en' ? 'featured' : 'à la une'}`,
    `${pending.content ?? 0} ${dict.locale === 'ar' ? 'محتوى' : dict.locale === 'en' ? 'content' : 'contenu(s)'}`,
    `${pending.restaurant ?? 0} ${dict.locale === 'ar' ? 'بيانات المطعم' : dict.locale === 'en' ? 'restaurant info' : 'information(s) restaurant'}`,
    `${pending.media ?? 0} ${dict.locale === 'ar' ? 'وسائط' : dict.locale === 'en' ? 'media' : 'média(s)'}`,
  ]
  return parts.join(' · ')
}

function renderCurrent(menu: AdminMenuPage, check: PublicationCheck, preview: DraftPreview): void {
  const dict = getActiveAdminDict()
  currentVersion = menu.publication.version
  nextVersion = Math.max(preview.draftOfVersion, currentVersion + 1)
  latestCheck = check
  const pending = check.pending ?? { total: 0 }
  currentRoot.replaceChildren(
    el('div', { className: 'summary-row' }, [
      summaryItem(dict.publicationPage.currentVersionLabel, `v${currentVersion}`, formatDate(menu.publication.publishedAt)),
      summaryItem(
        dict.publicationPage.pendingChangesLabel,
        pending.total === 0 ? dict.common.none : `${pending.total}`,
        pendingSummary(check),
      ),
      summaryItem(dict.publicationPage.nextVersionLabel, `v${nextVersion}`, publicationStateLabel(menu.publication.status)),
    ]),
  )
  publishButton.textContent = dict.publicationPage.publishButton
  syncButtons()
}

function issueList(messages: string[], className: string): HTMLElement {
  const list = el('ul', { className: 'issue-list' })
  for (const message of messages) list.append(el('li', { className: `issue ${className}`, text: message }))
  return list
}

function renderCheck(check: PublicationCheck): void {
  const dict = getActiveAdminDict()
  checkRoot.replaceChildren()
  const errors = check.issues.filter((issue) => issue.level === 'error').map((issue) => issue.message)
  const warnings = check.issues.filter((issue) => issue.level === 'warning').map((issue) => issue.message)
  const notes = (check.notes ?? []).filter(Boolean)

  if (errors.length === 0 && warnings.length === 0 && notes.length === 0) {
    checkRoot.append(el('p', { className: 'muted', text: dict.publicationPage.noWarningsNotice }))
    return
  }

  if (errors.length > 0) {
    checkRoot.append(
      el('div', { className: 'issue-group' }, [
        el('h4', { className: 'issue-group-title', text: dict.publicationPage.errorsTitle }),
        issueList(errors, 'error'),
      ]),
    )
  }
  if (warnings.length > 0) {
    checkRoot.append(
      el('div', { className: 'issue-group' }, [
        el('h4', { className: 'issue-group-title', text: dict.publicationPage.warningsTitle }),
        issueList(warnings, 'warning'),
      ]),
    )
  }
  if (notes.length > 0) {
    checkRoot.append(
      el('div', { className: 'issue-group' }, [
        el('h4', { className: 'issue-group-title', text: dict.publicationPage.notesTitle }),
        issueList(notes, 'info'),
      ]),
    )
  }
}

function renderHistory(history: PublicationHistoryItem[]): void {
  const dict = getActiveAdminDict()
  historyRoot.replaceChildren()
  if (history.length === 0) {
    historyRoot.append(
      el('p', { className: 'muted', text: dict.publicationPage.noHistoryNotice }),
    )
  } else {
    const list = el('ul', { className: 'activity-list' })
    const systemLabel = dict.locale === 'ar' ? 'النظام' : dict.locale === 'en' ? 'System' : 'Système'
    for (const item of history) {
      list.append(
        el('li', {}, [
          el('span', { className: 'activity-action', text: `v${item.version} · ${publicationStateLabel(item.state)}` }),
          el('span', {
            className: 'activity-meta',
            text: `${item.publishedBy || systemLabel} · ${formatDate(item.publishedAt)}${item.notes ? ` · ${item.notes}` : ''}`,
          }),
        ]),
      )
    }
    historyRoot.append(list)
  }

  rollbackSelect.replaceChildren(
    el('option', { attrs: { value: '' }, text: dict.publicationPage.rollbackPlaceholder }),
  )
  const targets = history.filter(
    (item) => item.version !== currentVersion && ['published', 'superseded', 'rolled-back'].includes(item.state),
  )
  for (const item of targets) {
    rollbackSelect.append(
      el('option', {
        attrs: { value: String(item.version) },
        text: `v${item.version} · ${publicationStateLabel(item.state)} · ${formatDate(item.publishedAt)}`,
      }),
    )
  }
  syncButtons()
}

async function load(options: { silent?: boolean } = {}): Promise<void> {
  const dict = getActiveAdminDict()
  if (loading) return
  loading = true
  latestCheck = null
  syncButtons()
  if (!options.silent) setStatus(dict.publicationPage.checkingMsg)
  try {
    const [menu, check, preview, history] = await Promise.all([
      apiGet<AdminMenuPage>('/api/menu'),
      apiGet<PublicationCheck>('/api/publication/check'),
      apiGet<DraftPreview>('/api/preview'),
      apiGet<PublicationHistoryItem[]>('/api/publication/history'),
    ])
    renderCurrent(menu, check, preview)
    renderCheck(check)
    renderHistory(history)
    if (!options.silent) statusRoot.replaceChildren()
  } catch (error) {
    showPageError(error, statusRoot, () => void load())
  } finally {
    loading = false
    syncButtons()
  }
}

function confirmRow(label: string, value: string): HTMLElement {
  return el('div', { className: 'confirm-row' }, [
    el('span', { text: label }),
    el('strong', { text: value }),
  ])
}

function openPublishConfirmation(): void {
  const dict = getActiveAdminDict()
  const check = latestCheck
  if (!check?.ok || busy) return
  const warnings = check.issues.filter((issue) => issue.level === 'warning').map((issue) => issue.message)
  confirmDetails.replaceChildren(
    confirmRow(dict.publicationPage.confirmVersionToPublish, `v${nextVersion}`),
    confirmRow(dict.publicationPage.confirmCurrentVersion, `v${currentVersion}`),
    confirmRow(dict.publicationPage.confirmChanges, pendingSummary(check)),
    confirmRow(dict.publicationPage.confirmWarningsLabel, dict.publicationPage.confirmWarningsCount(warnings.length)),
  )
  confirmWarnings.replaceChildren(
    ...(warnings.length === 0
      ? [el('li', { text: dict.publicationPage.noWarningsNotice })]
      : warnings.map((message) => el('li', { text: message }))),
  )
  confirmDialog.showModal()
  confirmPublishButton.focus()
}

function showActionError(error: unknown): void {
  const dict = getActiveAdminDict()
  if (error instanceof AdminApiError && (error.status === 409 || error.code === 'CONFLICT')) {
    statusRoot.replaceChildren(
      statusBanner(dict.publicationPage.conflictNotice, 'error'),
      el('button', {
        className: 'button secondary',
        text: dict.publicationPage.refreshStatusButton,
        type: 'button',
        attrs: { 'data-publication-refresh': '' },
      }),
    )
    statusRoot.querySelector('[data-publication-refresh]')?.addEventListener('click', () => void load())
    return
  }
  showPageError(error, statusRoot, () => void load())
}

async function confirmedPublish(): Promise<void> {
  const dict = getActiveAdminDict()
  if (busy || loading || !latestCheck?.ok) return
  confirmDialog.close()
  busy = true
  syncButtons()
  setStatus(dict.publicationPage.publishingNotice)
  try {
    const result = await apiMutate<PublishResult>('POST', '/api/publication/publish', {
      correlationId: crypto.randomUUID(),
      notes: notesInput.value.trim(),
      expectedVersion: currentVersion,
    })
    notesInput.value = ''
    setStatus(dict.publicationPage.publishedSuccessNotice(result.version), 'success')
    await load({ silent: true })
  } catch (error) {
    showActionError(error)
  } finally {
    busy = false
    syncButtons()
  }
}

async function rollback(): Promise<void> {
  const dict = getActiveAdminDict()
  const version = Number(rollbackSelect.value)
  if (!Number.isSafeInteger(version) || version < 1 || busy) return
  const confirmed = window.confirm(
    dict.publicationPage.rollbackConfirmPrompt(version, currentVersion),
  )
  if (!confirmed) return
  busy = true
  syncButtons()
  setStatus(dict.publicationPage.rollingBackNotice)
  try {
    const result = await apiMutate<RollbackResult>('POST', '/api/publication/rollback', {
      correlationId: crypto.randomUUID(),
      expectedVersion: currentVersion,
      version,
      notes: notesInput.value.trim(),
    })
    setStatus(
      dict.publicationPage.rollbackSuccessNotice(result.version, result.rolledBackFrom),
      'success',
    )
    await load({ silent: true })
  } catch (error) {
    showActionError(error)
  } finally {
    busy = false
    syncButtons()
  }
}

publishButton.addEventListener('click', openPublishConfirmation)
confirmPublishButton.addEventListener('click', () => void confirmedPublish())
confirmCancelButton.addEventListener('click', () => confirmDialog.close())
confirmDialog.addEventListener('close', () => publishButton.focus())
rollbackButton.addEventListener('click', () => void rollback())
rollbackSelect.addEventListener('change', syncButtons)
reloadButton.addEventListener('click', () => void load())
void load()
