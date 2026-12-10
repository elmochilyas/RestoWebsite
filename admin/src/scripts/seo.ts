import { apiGet, showPageError, type AdminContentSeoPage, type AdminContentState } from '../lib/api-client'
import { el } from '../lib/dom'
import { getActiveAdminDict, trAdmin } from '../lib/i18n'

function required<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error(`Élément introuvable: ${selector}`)
  return node
}

const root = required<HTMLElement>('[data-seo-overview]')
const reloadButton = required<HTMLButtonElement>('[data-seo-reload]')

interface TranslationOverviewPayload {
  locales: Array<{
    locale: 'fr' | 'en' | 'ar'
    isDefault: boolean
    isPublished: boolean
    total: number
    missing: number
    machine: number
    reviewed: number
    verified: number
    needsReview: number
    readyToPublish: boolean
  }>
}

const LOCALES = ['fr', 'en', 'ar'] as const
type SeoLocale = (typeof LOCALES)[number]

const ROUTE_SPECS: Array<{ pageId: 'home' | 'menu'; locale: SeoLocale; path: string; nameKey: 'Accueil' | 'Carte' }> = [
  { pageId: 'home', locale: 'fr', path: '/', nameKey: 'Accueil' },
  { pageId: 'menu', locale: 'fr', path: '/menu', nameKey: 'Carte' },
  { pageId: 'home', locale: 'en', path: '/en', nameKey: 'Accueil' },
  { pageId: 'menu', locale: 'en', path: '/en/menu', nameKey: 'Carte' },
  { pageId: 'home', locale: 'ar', path: '/ar', nameKey: 'Accueil' },
  { pageId: 'menu', locale: 'ar', path: '/ar/menu', nameKey: 'Carte' },
]

function field(label: string, value: string, dir: 'ltr' | 'rtl' = 'ltr'): HTMLElement {
  const dict = getActiveAdminDict()
  const fallback = dict.locale === 'ar' ? 'غير محدد' : dict.locale === 'en' ? 'Not specified' : 'Non renseigné'
  return el('div', { className: 'seo-field' }, [
    el('span', { className: 'seo-field-label', text: label }),
    el('span', { className: 'seo-field-value', attrs: { dir }, text: value || fallback }),
  ])
}

function snippetPreview(
  spec: (typeof ROUTE_SPECS)[number],
  page: AdminContentSeoPage | undefined,
): HTMLElement {
  const dict = getActiveAdminDict()
  const dir = spec.locale === 'ar' ? 'rtl' : 'ltr'
  const title = page?.metaTitle || 'Peri Peri Grill — Agadir Bay'
  const desc = page?.metaDescription || ''
  const socialTitle = page?.socialTitle || title
  const socialDesc = page?.socialDescription || desc

  return el('div', { className: 'seo-snippet-preview', attrs: { dir } }, [
    el('div', { className: 'seo-field-label', text: dict.seoPage.searchPreviewLabel }),
    el('div', { className: 'seo-snippet-url', attrs: { dir: 'ltr' }, text: `${trAdmin('https://<domaine-client>')}${spec.path}` }),
    el('div', { className: 'seo-snippet-title', text: title }),
    el('div', { className: 'seo-snippet-desc', text: desc }),
    el('div', {
      className: 'notice',
      attrs: { style: 'margin-top:8px;font-size:12px' },
      text: `OG: ${socialTitle} — ${socialDesc}`,
    }),
  ])
}

function routeCard(
  spec: (typeof ROUTE_SPECS)[number],
  page: AdminContentSeoPage | undefined,
  localeSummary: TranslationOverviewPayload['locales'][number] | undefined,
  allPagesInLocale: AdminContentSeoPage[],
): HTMLElement {
  const dict = getActiveAdminDict()
  const isAr = dict.locale === 'ar'
  const isEn = dict.locale === 'en'

  const warnings: string[] = []
  let chipText = isAr ? 'غير مهيأة' : isEn ? 'Not configured' : 'Non configurée'
  let chipClass = 'draft'
  const localeActive = Boolean(localeSummary?.isPublished)

  if (page) {
    if (!localeActive) {
      chipText = isAr ? 'لغة في المسودة (غير قابلة للفهرسة)' : isEn ? 'Draft locale (noindex)' : 'Langue en brouillon (non indexable)'
      chipClass = 'draft'
    } else if (page.hasUnpublishedChanges) {
      chipText = isAr ? 'تعديل بانتظار النشر' : isEn ? 'Edit to publish' : 'Modification à publier'
      chipClass = 'draft'
    } else if (page.status === 'published') {
      chipText = isAr ? 'منشورة' : isEn ? 'Published' : 'Publiée'
      chipClass = 'published'
    } else {
      chipText = isAr ? 'بانتظار النشر' : isEn ? 'To publish' : 'À publier'
      chipClass = 'draft'
    }
    if (page.robots !== 'index, follow') warnings.push(isAr ? 'هذه الصفحة غير قابلة للفهرسة.' : isEn ? 'This page is not indexable.' : 'Cette page n’est pas indexable.')
    if (page.metaTitle.trim().length < 10) warnings.push(isAr ? 'العنوان قصير جداً (١٠ أحرف كحد أدنى).' : isEn ? 'Title is too short (min 10 characters).' : 'Le titre est trop court (10 caractères minimum).')
    if (page.metaDescription.trim().length < 40) {
      warnings.push(isAr ? 'الوصف قصير جداً (٤٠ حرفاً كحد أدنى).' : isEn ? 'Description is too short (min 40 characters).' : 'La description est trop courte (40 caractères minimum).')
    }
    if (localeSummary && !localeSummary.readyToPublish) {
      warnings.push(
        isAr
          ? `ترجمة ${spec.locale.toUpperCase()} غير مكتملة أو لم تُعتمد بعد (${localeSummary.machine + localeSummary.needsReview} للمراجعة، ${localeSummary.missing} مفقودة).`
          : isEn
            ? `Translation ${spec.locale.toUpperCase()} incomplete or unreviewed (${localeSummary.machine + localeSummary.needsReview} to review, ${localeSummary.missing} missing).`
            : `Traduction ${spec.locale.toUpperCase()} incomplète ou non révisée (${localeSummary.machine + localeSummary.needsReview} à réviser, ${localeSummary.missing} manquante(s)).`,
      )
    }
    const duplicates = allPagesInLocale.filter(
      (entry) => entry.pageId !== page.pageId && entry.canonicalPath === page.canonicalPath,
    )
    if (duplicates.length > 0) warnings.push(isAr ? 'بيانات وصفية أخرى تستخدم نفس الرابط الأساسي.' : isEn ? 'Another page shares the same canonical path.' : 'Une autre métadonnée utilise la même adresse canonique.')
  }

  const verification = page?.isVerified
    ? el('span', { className: 'verification-badge verified', text: isAr ? 'معلومات مؤكدة' : isEn ? 'Verified info' : 'Informations vérifiées' })
    : el('span', { className: 'verification-badge needs-check', text: isAr ? 'بانتظار التأكيد' : isEn ? 'Pending verification' : 'Vérification à confirmer' })

  const dir = spec.locale === 'ar' ? 'rtl' : 'ltr'
  const completenessText = localeSummary
    ? `${localeSummary.reviewed + localeSummary.verified}/${localeSummary.total} ${isAr ? 'معتمدة' : isEn ? 'reviewed' : 'révisées'}`
    : '—'

  return el('article', { className: 'seo-route-card', attrs: { 'data-seo-route': spec.path } }, [
    el('div', { className: 'seo-route-head' }, [
      el('div', {}, [
        el('h3', { className: 'seo-route-name', text: `${trAdmin(spec.nameKey)} (${spec.locale.toUpperCase()})` }),
        el('span', { className: 'seo-route-path', attrs: { dir: 'ltr' }, text: spec.path }),
      ]),
      el('span', { className: `state-chip ${chipClass}`, text: chipText }),
    ]),
    el('div', { className: 'seo-fields' }, [
      field(`${dict.seoPage.titleLabel} (${page?.metaTitle.length ?? 0} ${trAdmin('car.')})`, page?.metaTitle ?? '', dir),
      field(`${dict.seoPage.descriptionLabel} (${page?.metaDescription.length ?? 0} ${trAdmin('car.')})`, page?.metaDescription ?? '', dir),
      field(
        dict.seoPage.socialImageLabel,
        page?.socialImageAssetId ? (isAr ? 'صورة محددة' : isEn ? 'Image defined' : 'Image définie') : (isAr ? 'لا توجد صورة' : isEn ? 'No image set' : 'Aucune image définie'),
      ),
      field(dict.seoPage.canonicalLabel, spec.path, 'ltr'),
      field(dict.seoPage.completenessLabel, completenessText),
    ]),
    snippetPreview(spec, page),
    el('div', { className: 'action-bar', attrs: { style: 'margin-top:14px' } }, [
      el('a', {
        className: 'button secondary small',
        text: dict.seoPage.editMetadata,
        attrs: { href: '/content#content-seo-title' },
      }),
      verification,
    ]),
    warnings.length > 0
      ? el('ul', { className: 'seo-warning-list' }, warnings.map((message) => el('li', { text: message })))
      : null,
  ])
}

async function load(): Promise<void> {
  try {
    const [frState, enState, arState, translations] = await Promise.all([
      apiGet<AdminContentState>('/api/content?locale=fr'),
      apiGet<AdminContentState>('/api/content?locale=en'),
      apiGet<AdminContentState>('/api/content?locale=ar'),
      apiGet<TranslationOverviewPayload>('/api/translations'),
    ])

    const seoPagesByLocale: Record<SeoLocale, AdminContentSeoPage[]> = {
      fr: frState.seo,
      en: enState.seo,
      ar: arState.seo,
    }

    const cards = ROUTE_SPECS.map((spec) => {
      const localePages = seoPagesByLocale[spec.locale] ?? []
      const page = localePages.find((entry) => entry.pageId === spec.pageId && entry.locale === spec.locale)
      const summary = translations.locales.find((entry) => entry.locale === spec.locale)
      return routeCard(spec, page, summary, localePages)
    })

    root.replaceChildren(...cards)
  } catch (error) {
    showPageError(error, root, () => void load())
  }
}

reloadButton.addEventListener('click', () => void load())
void load()
