import { apiGet, formatDate, showPageError, type AuditHistoryItem, type PublicationHistoryItem } from '../lib/api-client'
import { el, publicationStateLabel, statusBanner } from '../lib/dom'
import { getActiveAdminDict } from '../lib/i18n'

function required<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error(`Élément introuvable: ${selector}`)
  return node
}

const statusRoot = required<HTMLElement>('[data-history-status]')
const auditRoot = required<HTMLElement>('[data-audit-history]')
const publicationRoot = required<HTMLElement>('[data-publication-timeline]')
const reloadButton = required<HTMLButtonElement>('[data-history-reload]')

async function load(): Promise<void> {
  const dict = getActiveAdminDict()
  statusRoot.replaceChildren(statusBanner(dict.historyPage.loadingAudit))
  try {
    const [audit, publications] = await Promise.all([
      apiGet<AuditHistoryItem[]>('/api/history?limit=100'),
      apiGet<PublicationHistoryItem[]>('/api/publication/history'),
    ])
    renderAudit(audit)
    renderPublications(publications)
    statusRoot.replaceChildren(statusBanner(dict.historyPage.loadedAudit, 'success'))
  } catch (error) {
    showPageError(error, statusRoot, () => void load())
  }
}

function renderAudit(items: AuditHistoryItem[]): void {
  const dict = getActiveAdminDict()
  auditRoot.replaceChildren()
  if (items.length === 0) {
    auditRoot.append(el('p', { className: 'muted', text: dict.historyPage.noActivity }))
    return
  }
  const list = el('ul', { className: 'activity-list' })
  for (const item of items) {
    const actionText = dict.actionLabels[item.action] ?? item.action
    const outcomeText = dict.outcomeLabels[item.outcome] ?? item.outcome
    const systemLabel = dict.locale === 'ar' ? 'النظام' : dict.locale === 'en' ? 'System' : 'Système'
    list.append(
      el('li', {}, [
        el('div', { className: 'history-item-head' }, [
          el('span', { className: 'activity-action', text: actionText }),
          el('span', { className: `history-badge ${item.outcome}`, text: outcomeText }),
        ]),
        el('span', {
          className: 'activity-meta',
          text: `${item.actorEmail || systemLabel} · ${formatDate(item.createdAt)}`,
        }),
      ]),
    )
  }
  auditRoot.append(list)
}

function renderPublications(items: PublicationHistoryItem[]): void {
  const dict = getActiveAdminDict()
  publicationRoot.replaceChildren()
  if (items.length === 0) {
    publicationRoot.append(el('p', { className: 'muted', text: dict.historyPage.noPublications }))
    return
  }
  const list = el('ul', { className: 'activity-list' })
  for (const item of items) {
    const systemLabel = dict.locale === 'ar' ? 'النظام' : dict.locale === 'en' ? 'System' : 'Système'
    list.append(
      el('li', {}, [
        el('div', { className: 'history-item-head' }, [
          el('span', { className: 'activity-action', text: `v${item.version} · ${publicationStateLabel(item.state)}` }),
        ]),
        el('span', {
          className: 'activity-meta',
          text: `${item.publishedBy || systemLabel} · ${formatDate(item.publishedAt)}${item.notes ? ` · ${item.notes}` : ''}`,
        }),
      ]),
    )
  }
  publicationRoot.append(list)
}

reloadButton.addEventListener('click', () => void load())
void load()
