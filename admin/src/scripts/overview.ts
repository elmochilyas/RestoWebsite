import { getActiveAdminDict } from '../lib/i18n'
import { publicationStateLabel } from '../lib/dom'
import { formatDate } from '../lib/api-client'

interface OverviewPayload {
  generatedAt: string
  restaurantName: string
  publication: { version: number; status: string; publishedAt: string | null }
  metrics: {
    dishes: { total: number; published: number; unavailable: number }
    categories: { total: number }
    featured: { total: number }
    media: { total: number }
    unverifiedFacts: { total: number }
  }
  recentActivity: Array<{
    id: string
    action: string
    actorEmail: string
    targetType: string
    createdAt: string
  }>
  pendingFacts: Array<{ id: string; fieldName: string; reason: string }>
}

interface ApiResponse {
  data?: OverviewPayload
  error?: { code: string; message: string }
  logoutUrl?: string | null
}

function getNumberFormatter() {
  const dict = getActiveAdminDict()
  const locale = dict.locale === 'ar' ? 'ar-MA' : dict.locale === 'en' ? 'en-US' : 'fr-MA'
  return new Intl.NumberFormat(locale)
}

function clearSkeletons(): void {
  document.querySelectorAll<HTMLElement>('[data-skeleton]').forEach((node) => {
    if (node.hasAttribute('data-metric')) {
      node.classList.remove('skeleton')
      node.removeAttribute('data-skeleton')
    } else node.remove()
  })
}

function setMetric(key: string, value: number, note: string): void {
  const wrapper = document.querySelector<HTMLElement>(`[data-metric="${key}"]`)
  if (!wrapper) return
  const valueNode = wrapper.querySelector<HTMLElement>('[data-metric-value]')
  const noteNode = wrapper.querySelector<HTMLElement>('[data-metric-note]')
  if (valueNode) valueNode.textContent = getNumberFormatter().format(value)
  if (noteNode) noteNode.textContent = note
  wrapper.classList.remove('skeleton')
  wrapper.removeAttribute('data-skeleton')
}

function renderList(container: HTMLElement, nodes: HTMLElement[], emptyTitle: string, emptyText: string): void {
  container.replaceChildren()
  if (nodes.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'empty-state'
    const inner = document.createElement('div')
    const strong = document.createElement('strong')
    strong.textContent = emptyTitle
    const span = document.createElement('span')
    span.textContent = emptyText
    inner.append(strong, span)
    empty.append(inner)
    container.append(empty)
    return
  }
  const list = document.createElement('ul')
  list.className = container.dataset.listClass ?? 'activity-list'
  nodes.forEach((node) => {
    const item = document.createElement('li')
    item.append(node)
    list.append(item)
  })
  container.append(list)
}

function render(payload: OverviewPayload): void {
  const dict = getActiveAdminDict()
  clearSkeletons()

  const publishedLabel = dict.locale === 'ar' ? 'منشور' : dict.locale === 'en' ? 'published' : 'publiés'
  const unavailableLabel = dict.locale === 'ar' ? 'غير متوفر' : dict.locale === 'en' ? 'unavailable' : 'indisponibles'
  const categoriesNote = dict.locale === 'ar' ? 'فئات القائمة النشطة' : dict.locale === 'en' ? 'Active menu categories' : 'Catégories actives du menu'
  const publishedNote = dict.locale === 'ar' ? 'معروضة على الموقع للجمهور' : dict.locale === 'en' ? 'Visible on public site' : 'Visibles sur le site public'
  const unavailableNote = dict.locale === 'ar' ? 'تتطلب المراجعة قبل النشر' : dict.locale === 'en' ? 'Review before publishing' : 'À vérifier avant publication'
  const featuredNote = dict.locale === 'ar' ? 'أطباق مميزة في الصفحة الرئيسية' : dict.locale === 'en' ? 'Homepage featured dishes' : 'Section plats à la une de l’accueil'
  const factsNote = dict.locale === 'ar' ? 'معلومات بحاجة لتأكيد الإدارة' : dict.locale === 'en' ? 'Details to confirm with owner' : 'Informations à confirmer par le propriétaire'

  setMetric('dishes', payload.metrics.dishes.total, `${payload.metrics.dishes.published} ${publishedLabel} · ${payload.metrics.dishes.unavailable} ${unavailableLabel}`)
  setMetric('categories', payload.metrics.categories.total, categoriesNote)
  setMetric('published', payload.metrics.dishes.published, publishedNote)
  setMetric('unavailable', payload.metrics.dishes.unavailable, unavailableNote)
  setMetric('featured', payload.metrics.featured.total, featuredNote)
  setMetric('facts', payload.metrics.unverifiedFacts.total, factsNote)

  const publication = document.querySelector<HTMLElement>('[data-publication]')
  if (publication) {
    publication.replaceChildren()
    const title = document.createElement('p')
    title.className = 'metric-label'
    title.textContent = dict.locale === 'ar' ? 'آخر نشر' : dict.locale === 'en' ? 'Latest release' : 'Dernière publication'
    const version = document.createElement('strong')
    version.className = 'metric-value'
    version.textContent = `v${payload.publication.version}`
    const detail = document.createElement('p')
    detail.className = 'metric-note'
    detail.textContent = `${publicationStateLabel(payload.publication.status)} · ${formatDate(payload.publication.publishedAt)}`
    publication.append(title, version, detail)
  }

  const activity = document.querySelector<HTMLElement>('[data-activity]')
  if (activity) {
    const nodes = payload.recentActivity.map((item) => {
      const wrapper = document.createElement('div')
      const action = document.createElement('span')
      action.className = 'activity-action'
      action.textContent = dict.actionLabels[item.action] ?? item.action
      const meta = document.createElement('span')
      meta.className = 'activity-meta'
      meta.textContent = `${item.actorEmail || (dict.locale === 'ar' ? 'النظام' : dict.locale === 'en' ? 'System' : 'Système')} · ${item.targetType} · ${formatDate(item.createdAt)}`
      wrapper.append(action, meta)
      return wrapper
    })
    const noActTitle = dict.locale === 'ar' ? 'لا يوجد نشاط حديث' : dict.locale === 'en' ? 'No recent activity' : 'Aucune activité récente'
    const noActDesc = dict.locale === 'ar' ? 'ستظهر هنا الإجراءات الإدارية المسجلة.' : dict.locale === 'en' ? 'Administrative actions will appear here.' : 'Les actions d’administration apparaîtront ici.'
    renderList(activity, nodes, noActTitle, noActDesc)
  }

  const facts = document.querySelector<HTMLElement>('[data-facts]')
  if (facts) {
    const nodes = payload.pendingFacts.map((fact) => {
      const wrapper = document.createElement('div')
      const name = document.createElement('span')
      name.className = 'fact-name'
      name.textContent = fact.fieldName
      const reason = document.createElement('span')
      reason.className = 'fact-reason'
      reason.textContent = fact.reason
      wrapper.append(name, reason)
      return wrapper
    })
    const noFactsTitle = dict.locale === 'ar' ? 'تم تأكيد كافة البيانات' : dict.locale === 'en' ? 'All information verified' : 'Tout est vérifié'
    const noFactsDesc = dict.locale === 'ar' ? 'لا توجد بيانات بانتظار التأكيد.' : dict.locale === 'en' ? 'No information pending confirmation.' : 'Aucune information en attente de confirmation.'
    renderList(facts, nodes, noFactsTitle, noFactsDesc)
  }
}

function renderError(message: string, logoutUrl: string | null, isAuth: boolean): void {
  clearSkeletons()
  const dict = getActiveAdminDict()
  const root = document.querySelector<HTMLElement>('[data-overview-status]')
  if (!root) return
  root.replaceChildren()
  const panel = document.createElement('div')
  panel.className = 'error-panel'
  const strong = document.createElement('strong')
  strong.textContent = isAuth ? dict.common.sessionRenewTitle : (dict.locale === 'ar' ? 'تعذر تحميل لوحة التحكم' : dict.locale === 'en' ? 'Unable to load dashboard' : 'Impossible de charger la vue d’ensemble')
  const text = document.createElement('p')
  text.textContent = message
  panel.append(strong, text)
  if (logoutUrl) {
    const link = document.createElement('a')
    link.href = logoutUrl
    link.textContent = dict.common.reconnectAccess
    link.style.display = 'inline-block'
    link.style.marginTop = '10px'
    link.style.fontWeight = '700'
    panel.append(link)
  }
  root.append(panel)
}

async function initOverview(): Promise<void> {
  const dict = getActiveAdminDict()
  try {
    const response = await fetch('/api/overview', {
      headers: { accept: 'application/json' },
      cache: 'no-store',
      credentials: 'same-origin',
    })
    const payload = (await response.json()) as ApiResponse
    if (!response.ok || !payload.data) {
      renderError(
        payload.error?.message ?? dict.common.unknownError,
        payload.logoutUrl ?? null,
        response.status === 401 || response.status === 403,
      )
      return
    }
    render(payload.data)
  } catch {
    renderError(dict.locale === 'ar' ? 'خادم الإدارة غير متاح حالياً.' : dict.locale === 'en' ? 'Admin server is temporarily unavailable.' : 'Le serveur administratif est momentanément indisponible.', null, false)
  }
}

if (typeof document !== 'undefined') {
  void initOverview()
}
