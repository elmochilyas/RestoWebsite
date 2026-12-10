import { trAdmin } from '../lib/i18n'
import { apiGet, formatDate, formatMad, showPageError, type DraftPreview } from '../lib/api-client'
import { el, statusBanner } from '../lib/dom'

function required<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error(`Élément introuvable: ${selector}`)
  return node
}

const statusRoot = required<HTMLElement>('[data-preview-status]')
const summaryRoot = required<HTMLElement>('[data-preview-summary]')
const actionsRoot = required<HTMLElement>('[data-preview-actions]')
const issuesRoot = required<HTMLElement>('[data-preview-issues]')
const catalogRoot = required<HTMLElement>('[data-preview-catalog]')
const reloadButton = required<HTMLButtonElement>('[data-preview-reload]')

function localized(values: Record<string, string> | undefined): string {
  return values?.fr || values?.en || values?.ar || ''
}

function issueList(messages: string[], className: string): HTMLElement {
  const list = el('ul', { className: 'issue-list' })
  for (const message of messages) list.append(el('li', { className: `issue ${className}`, text: message }))
  return list
}

function skeletonCard(): HTMLElement {
  return el('article', { className: 'card nested-card preview-skeleton-card', attrs: { 'aria-hidden': 'true' } }, [
    el('div', { className: 'card-head' }, [
      el('span', { className: 'skeleton-line skeleton-title' }),
      el('span', { className: 'skeleton-line skeleton-meta' }),
    ]),
    el('ul', { className: 'preview-item-list' },
      Array.from({ length: 4 }, () =>
        el('li', { className: 'preview-skeleton-row' }, [
          el('span', { className: 'skeleton-line' }),
          el('span', { className: 'skeleton-line skeleton-meta' }),
        ]),
      ),
    ),
  ])
}

function issuesPlaceholder(): HTMLElement {
  return el('div', { className: 'preview-issues-placeholder', attrs: { 'aria-hidden': 'true' } }, [
    el('span', { className: 'skeleton-line skeleton-title' }),
    el('span', { className: 'skeleton-line' }),
    el('span', { className: 'skeleton-line' }),
    el('span', { className: 'skeleton-line skeleton-meta' }),
  ])
}

function renderLoading(): void {
  statusRoot.textContent = trAdmin('Chargement de l’aperçu privé…')
  summaryRoot.replaceChildren(statusBanner(trAdmin('Chargement de l’aperçu privé…')))
  actionsRoot.replaceChildren(
    el('span', { className: 'button secondary preview-placeholder', text: 'Chargement', attrs: { 'aria-hidden': 'true' } }),
    el('span', { className: 'button secondary preview-placeholder', text: 'Chargement', attrs: { 'aria-hidden': 'true' } }),
  )
  catalogRoot.replaceChildren(...Array.from({ length: 8 }, skeletonCard))
  issuesRoot.replaceChildren(issuesPlaceholder())
}

function renderSummary(preview: DraftPreview): void {
  const errors = preview.issues.filter((issue) => issue.level === 'error')
  const warnings = preview.issues.filter((issue) => issue.level === 'warning')
  const ready = preview.canPublish && errors.length === 0
  const chipClass = errors.length > 0 ? 'draft' : warnings.length > 0 ? 'warning' : 'published'
  const chipText =
    errors.length > 0
      ? trAdmin('Blocages à corriger')
      : warnings.length > 0
        ? trAdmin('Prêt avec avertissements')
        : trAdmin('Prêt à publier')

  summaryRoot.replaceChildren(
    el('div', { className: 'publication-strip' }, [
      el('span', { className: 'publication-version', text: `Prochaine version v${preview.draftOfVersion}` }),
      el('span', { className: `state-chip ${chipClass}`, text: chipText }),
      el('span', { className: 'publication-detail', text: `Générée le ${formatDate(preview.catalog.generatedAt)}` }),
      el('span', {
        className: 'publication-detail',
        text: `${errors.length} blocage(s) · ${warnings.length} avertissement(s)`,
      }),
    ]),
  )

  actionsRoot.replaceChildren(
    ready
      ? el('a', { className: 'button primary', text: trAdmin('Publier les modifications'), attrs: { href: '/publication' } })
      : el('a', {
          className: 'button secondary',
          text: trAdmin('Voir les blocages'),
          attrs: { href: '#preview-issues-title' },
        }),
    el('a', { className: 'button secondary', text: trAdmin('Vérifier le détail'), attrs: { href: '#preview-issues-title' } }),
  )
}

function renderIssues(preview: DraftPreview): void {
  issuesRoot.replaceChildren()
  const errors = preview.issues.filter((issue) => issue.level === 'error').map((issue) => issue.message)
  const warnings = preview.issues.filter((issue) => issue.level === 'warning').map((issue) => issue.message)
  const notes = (preview.notes ?? []).filter(Boolean)

  if (errors.length === 0 && warnings.length === 0 && notes.length === 0) {
    issuesRoot.append(el('p', { className: 'muted', text: trAdmin('Aucun blocage ni avertissement détecté.') }))
    return
  }
  if (errors.length > 0) {
    issuesRoot.append(
      el('div', { className: 'issue-group' }, [
        el('h4', { className: 'issue-group-title', text: trAdmin('À corriger avant publication') }),
        issueList(errors, 'error'),
      ]),
    )
  }
  if (warnings.length > 0) {
    issuesRoot.append(
      el('div', { className: 'issue-group' }, [
        el('h4', { className: 'issue-group-title', text: trAdmin('Points à vérifier') }),
        issueList(warnings, 'warning'),
      ]),
    )
  }
  if (notes.length > 0) {
    issuesRoot.append(
      el('div', { className: 'issue-group' }, [
        el('h4', { className: 'issue-group-title', text: trAdmin('À savoir') }),
        issueList(notes, 'info'),
      ]),
    )
  }
}

function renderCatalog(preview: DraftPreview): void {
  catalogRoot.replaceChildren()
  for (const category of preview.catalog.menu.categories) {
    const items = el('ul', { className: 'preview-item-list' })
    for (const item of category.items) {
      const prices = item.variants
        .filter((variant) => variant.isAvailable)
        .map((variant) => `${localized(variant.names) || 'Prix'} : ${formatMad(variant.priceMadMinor)}`)
        .join(' · ')
      items.append(
        el('li', {}, [
          el('strong', { text: localized(item.names) || item.id }),
          el('span', {
            className: 'list-row-meta',
            text: `${item.isAvailable ? trAdmin('disponible') : trAdmin('indisponible')}${prices ? ` · ${prices}` : ''}`,
          }),
        ]),
      )
    }
    catalogRoot.append(
      el('article', { className: 'card nested-card' }, [
        el('div', { className: 'card-head' }, [
          el('h3', { text: localized(category.displayNames) || localized(category.names) || category.id }),
          el('span', { text: `${category.items.length} ${trAdmin('plat(s)')}` }),
        ]),
        items,
      ]),
    )
  }
}

async function load(): Promise<void> {
  renderLoading()
  try {
    const preview = await apiGet<DraftPreview>('/api/preview')
    renderSummary(preview)
    renderCatalog(preview)
    renderIssues(preview)
    statusRoot.textContent = `Aperçu privé prêt pour la version v${preview.draftOfVersion}.`
  } catch (error) {
    showPageError(error, summaryRoot, () => void load())
    statusRoot.textContent = trAdmin('Aperçu privé indisponible.')
  }
}

reloadButton.addEventListener('click', () => void load())
void load()
