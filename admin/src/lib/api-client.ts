import { getActiveAdminDict, type AdminUiDictionary, trAdmin } from './i18n'
import { actionButton, el } from './dom'

export interface AdminApiFailure {
  status: number
  code: string
  message: string
  logoutUrl: string | null
}

export class AdminApiError extends Error implements AdminApiFailure {
  readonly status: number
  readonly code: string
  readonly logoutUrl: string | null

  constructor(failure: AdminApiFailure) {
    super(failure.message)
    this.name = 'AdminApiError'
    this.status = failure.status
    this.code = failure.code
    this.logoutUrl = failure.logoutUrl
  }
}

interface SuccessEnvelope<T> {
  data: T
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string }
  logoutUrl?: string | null
}

async function readEnvelope<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as SuccessEnvelope<T> & ErrorEnvelope
  if (!response.ok || payload.data === undefined) {
    throw new AdminApiError({
      status: response.status,
      code: payload.error?.code ?? 'REQUEST_FAILED',
      message: payload.error?.message ?? trAdmin('Réponse inattendue du serveur.'),
      logoutUrl: payload.logoutUrl ?? null,
    })
  }
  return payload.data
}

function commonHeaders(json: boolean): Headers {
  const headers = new Headers({
    accept: 'application/json',
    'x-correlation-id': crypto.randomUUID(),
  })
  if (json) headers.set('content-type', 'application/json')
  return headers
}

export function apiGet<T>(path: string): Promise<T> {
  return fetch(path, {
    method: 'GET',
    headers: commonHeaders(false),
    credentials: 'same-origin',
    cache: 'no-store',
  }).then(readEnvelope<T>)
}

export function apiMutate<T>(method: 'POST' | 'PUT' | 'PATCH', path: string, body: unknown): Promise<T> {
  return fetch(path, {
    method,
    headers: commonHeaders(true),
    credentials: 'same-origin',
    cache: 'no-store',
    body: JSON.stringify(body),
  }).then(readEnvelope<T>)
}

export interface AdminVariantSummary {
  id: string
  itemId: string
  name: string
  priceMadMinor: number
  sortOrder: number
  status: string
  isAvailable: boolean
  version: number
  hasUnpublishedChanges: boolean
}

export interface AdminDishSummary {
  id: string
  categoryId: string
  categoryName: string
  name: string
  description: string
  badge: string
  servesLabel: string
  sortOrder: number
  status: string
  isAvailable: boolean
  portionCount: number | null
  imageAssetId: string | null
  version: number
  updatedAt: string
  variants: AdminVariantSummary[]
  hasUnpublishedChanges: boolean
}

export interface AdminCategorySummary {
  id: string
  name: string
  displayName: string
  description: string
  names: Record<string, string>
  displayNames: Record<string, string>
  descriptions: Record<string, string>
  sortOrder: number
  status: string
  version: number
  updatedAt: string
  dishCount: number
  hasUnpublishedChanges: boolean
}

export interface AdminMenuPage {
  items: AdminDishSummary[]
  categories: AdminCategorySummary[]
  pagination: { page: number; perPage: number; total: number; totalPages: number }
  publication: {
    version: number
    status: string
    publishedAt: string
    pendingChanges: number
  }
}

export interface AdminDishDetail {
  item: AdminDishSummary
  names: Record<string, string>
  descriptions: Record<string, string>
  servesLabels: Record<string, string>
  badges: Record<string, string>
  variants: AdminVariantSummary[]
  variantNames: Record<string, Record<string, string>>
  mediaAssets: Array<{
    id: string
    label: string
    status: string
    kind: string
    placeholder: string
    verificationStatus: string
  }>
  revisions: Array<{
    id: string
    action: string
    before: unknown
    after: unknown
    actorEmail: string
    createdAt: string
  }>
}

export interface FeaturedCandidate {
  id: string
  name: string
  categoryName: string
  priceMadMinor: number | null
  isAvailable: boolean
  eligible: boolean
  reason: string | null
  imageAssetId: string | null
}

export interface AdminFeaturedState {
  selectedIds: string[]
  candidates: FeaturedCandidate[]
  eligibilityIssueCount: number
}

export interface PublicationIssue {
  level: 'error' | 'warning'
  message: string
}

export interface PublicationCheck {
  ok: boolean
  issues: PublicationIssue[]
  notes?: string[]
  captured: Array<{ type: string; id: string; version: number }>
  pending?: {
    total: number
    categories: number
    dishes: number
    variants: number
    featured: number
    content?: number
    restaurant?: number
    media?: number
  }
}

export interface PublicationHistoryItem {
  version: number
  snapshotKey: string
  state: string
  publishedAt: string
  publishedBy: string
  notes: string
}

export interface PublishResult {
  version: number
  snapshotKey: string
  checksumSha256: string
  publishedAt: string
  immutable: boolean
}

export interface RollbackResult {
  version: number
  snapshotKey: string
  rolledBackFrom: number
}

export interface AuditHistoryItem {
  id: string
  action: string
  targetType: string
  targetId: string
  actorEmail: string
  outcome: string
  createdAt: string
}

export interface DraftPreview {
  isPreview: true
  draftOfVersion: number
  canPublish: boolean
  issues: PublicationIssue[]
  notes?: string[]
  catalog: {
    version: number
    generatedAt: string
    menu: {
      categories: Array<{
        id: string
        names: Record<string, string>
        displayNames: Record<string, string>
        sortOrder: number
        items: Array<{
          id: string
          names: Record<string, string>
          descriptions: Record<string, string>
          isAvailable: boolean
          sortOrder: number
          variants: Array<{
            id: string
            names: Record<string, string>
            priceMadMinor: number
            isAvailable: boolean
          }>
        }>
      }>
      featuredItemIds: string[]
    }
  }
}

export function minorToMadInput(minor: number): string {
  return (Number(minor) / 100).toFixed(2)
}

export function formatMad(minor: number, customDict?: AdminUiDictionary): string {
  const dict = customDict ?? getActiveAdminDict()
  const locale = dict.locale === 'ar' ? 'ar-MA' : dict.locale === 'en' ? 'en-US' : 'fr-MA'
  return `${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(minor) / 100)} ${dict.common.currencyUnit}`
}

export function formatDate(value: string | null | undefined, customDict?: AdminUiDictionary): string {
  const dict = customDict ?? getActiveAdminDict()
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return dict.common.unknownDate
  const locale = dict.locale === 'ar' ? 'ar-MA' : dict.locale === 'en' ? 'en-US' : 'fr-MA'
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export interface AdminContentBlock {
  id: string
  key: string
  locale: string
  data: Record<string, unknown>
  status: string
  version: number
  hasUnpublishedChanges: boolean
}

export interface AdminContentFlavor {
  id: string
  sortOrder: number
  imageAssetId: string | null
  name: string
  tagline: string
  imageAlt: string
  status: string
  version: number
  hasUnpublishedChanges: boolean
}

export interface AdminContentReview {
  id: string
  sourceId: string
  locale: string
  quote: string
  reviewer: string
  sourceUrl: string
  topic: string
  authorLabel: string
  rating: number
  isTranslated: boolean
  isVerified: boolean
  sortOrder: number
  status: string
  version: number
  hasUnpublishedChanges: boolean
}

export interface AdminContentGalleryItem {
  id: string
  assetId: string
  aspect: string
  layoutRole: string
  objectPosition: string
  zoom: number
  kind: string
  sortOrder: number
  alt: string
  caption: string
  title: string
  subtitle: string
  status: string
  version: number
  hasUnpublishedChanges: boolean
}

export interface AdminContentSeoPage {
  pageId: string
  locale: string
  metaTitle: string
  metaDescription: string
  canonicalPath: string
  robots: string
  socialTitle?: string
  socialDescription?: string
  socialImageAssetId?: string | null
  isVerified: boolean
  status: string
  version: number
  hasUnpublishedChanges: boolean
}

export interface AdminContentPendingFact {
  id: string
  fieldName: string
  reason: string
  status: string
}

export interface AdminContentState {
  locale: string
  blocks: AdminContentBlock[]
  flavors: AdminContentFlavor[]
  reviews: AdminContentReview[]
  gallery: AdminContentGalleryItem[]
  seo: AdminContentSeoPage[]
  pendingFacts: AdminContentPendingFact[]
}

export interface AdminRestaurantDetails {
  id: string
  name: string
  locationName: string
  city: string
  tagline: string
  address: string
  description: string
  phoneDisplay: string
  phoneNormalized: string
  timezone: string
  defaultLocale: string
  status: string
  version: number
  hasUnpublishedChanges: boolean
}

export interface AdminRestaurantLink {
  id: string
  kind: string
  url: string
  label: string
  sortOrder: number
  isVerified: boolean
  verificationSource: string
  verifiedAt: string | null
  needsRechecking: boolean
  status: string
  version: number
  hasUnpublishedChanges: boolean
}

export interface AdminRestaurantHour {
  id: string
  dayOfWeek: number
  periodIndex: number
  opensMinute: number | null
  closesMinute: number | null
  closesNextDay: boolean
  isClosed: boolean
  isVerified: boolean
  verificationSource: string
  verifiedAt: string | null
  needsRechecking: boolean
  status: string
  version: number
  hasUnpublishedChanges: boolean
}

export interface AdminRestaurantSpecialHour {
  id: string
  date: string
  opensMinute: number | null
  closesMinute: number | null
  closesNextDay: boolean
  isClosed: boolean
  reason: string
  isVerified: boolean
  verificationSource: string
  verifiedAt: string | null
  needsRechecking: boolean
  status: string
  version: number
  hasUnpublishedChanges: boolean
}

export interface AdminRestaurantFact {
  id: string
  entityType: string
  entityId: string
  fieldName: string
  currentValue: string
  status: string
  source: string
  notes: string
  verifiedAt: string | null
  version: number
  hasUnpublishedChanges: boolean
}

export interface AdminRestaurantState {
  details: AdminRestaurantDetails
  links: AdminRestaurantLink[]
  hours: AdminRestaurantHour[]
  specialHours: AdminRestaurantSpecialHour[]
  facts: AdminRestaurantFact[]
}

/* Phase 5 — media library contracts (additive, browser-side mirrors). */

export type MediaKind = 'image' | 'video'
export type MediaStatus = 'staging' | 'published' | 'archived'
export type MediaProvenance =
  | 'illustration'
  | 'restaurant-photo-unverified'
  | 'restaurant-photo-owner-confirmed'
  | 'temporary-placeholder'
export type MediaPurpose = 'general' | 'menu-card' | 'featured' | 'gallery' | 'hero' | 'social' | 'story'
export type MediaCropPreset = 'original' | 'square' | 'menu-card' | 'featured' | 'gallery' | 'hero' | 'social'
export type MediaFileRole =
  | 'image-320'
  | 'image-640'
  | 'image-960'
  | 'image-1280'
  | 'image-1920'
  | 'image-social'
  | 'poster-320'
  | 'poster-640'
  | 'poster-1280'
  | 'video-720'
  | 'video-1080'

export interface MediaCrop {
  preset: MediaCropPreset
  x: number
  y: number
  width: number
  height: number
}

export interface MediaLibraryItem {
  id: string
  kind: MediaKind
  title: string
  altText: string
  caption: string
  familyId: string
  sourceAssetId?: string | null
  revokedAt?: string | null
  decorative: boolean
  provenance: string
  verificationStatus: string
  status: string
  version: number
  mimeType: string
  byteSize: number
  originalByteSize: number
  width: number | null
  height: number | null
  durationMs: number | null
  createdAt: string
  updatedAt: string
  publishedAt: string
  referenceCount: number
  previewPath: string
}

export interface MediaAssetFileView {
  id: string
  role: string
  kind: string
  width: number | null
  height: number | null
  mimeType: string
  byteSize: number
  isPrimary: boolean
  previewPath: string
}

export interface MediaReferenceView {
  type: string
  id: string
  field: string
  surface: string
}

export interface MediaRevisionView {
  id: string
  action: string
  actorEmail: string
  createdAt: string
}

export interface MediaAssetView extends MediaLibraryItem {
  translations: Partial<Record<'fr' | 'en' | 'ar', {
    altText: string
    caption: string
    translationStatus: string
    needsReview: boolean
  }>>
  files: MediaAssetFileView[]
  references: MediaReferenceView[]
  revisions: MediaRevisionView[]
}

export interface MediaListQuery {
  q?: string
  kind?: 'all' | MediaKind
  status?: 'all' | MediaStatus
  provenance?: 'all' | MediaProvenance
  sort?: 'newest' | 'oldest' | 'name' | 'size'
  limit?: number
  cursor?: string
}

export interface MediaListResult {
  items: MediaLibraryItem[]
  nextCursor: string | null
  total: number
  limit: number
}

export interface MediaUsageSummary {
  totalAssets: number
  stagingAssets: number
  publishedAssets: number
  archivedAssets: number
  trackedBytes: number
  stagingBytes: number
  largeFiles: number
  unusedAssets: number
  cleanupCandidates: Array<{ id: string; title: string; status: string; byteSize: number }>
}

export interface MediaUploadSession {
  sessionId: string
  familyId: string
  uploadPath: string
  expiresAt: string
  maxBytes: number
}

export interface UploadedObjectView {
  sessionId: string
  familyId: string
  status: string
  byteSize: number
  sha256: string
}

export interface AdminMeView {
  email: string
  authenticationSource: string
  environment: string
  logoutUrl: string | null
  capabilities: Record<string, string>
}

export function mediaBytesUrl(assetId: string, role?: string): string {
  const base = `/api/media/${encodeURIComponent(assetId)}/bytes`
  return role ? `${base}?role=${encodeURIComponent(role)}` : base
}

export function apiListMedia(query: MediaListQuery = {}): Promise<MediaListResult> {
  const params = new URLSearchParams({
    q: query.q ?? '',
    kind: query.kind ?? 'all',
    status: query.status ?? 'all',
    provenance: query.provenance ?? 'all',
    sort: query.sort ?? 'newest',
    limit: String(query.limit ?? 24),
    cursor: query.cursor ?? '',
  })
  return apiGet<MediaListResult>(`/api/media?${params.toString()}`)
}

/**
 * Raw media PUT. The browser sends the same-origin Origin header on non-GET
 * requests automatically; Origin is a forbidden header and cannot be set by JS.
 */
export function apiPutMediaBytes(
  path: string,
  bytes: Blob,
  contentType: string,
  signal?: AbortSignal,
): Promise<UploadedObjectView> {
  return fetch(path, {
    method: 'PUT',
    headers: {
      accept: 'application/json',
      'content-type': contentType,
      'x-correlation-id': crypto.randomUUID(),
    },
    credentials: 'same-origin',
    cache: 'no-store',
    body: bytes,
    signal,
  }).then(readEnvelope<UploadedObjectView>)
}

export interface MediaAssetFieldOptions {
  label: string
  hint?: string
  kind?: 'all' | 'image' | 'video'
  pickerLabel?: string
  pickerTitle?: string
  dataAttr?: string
}

/**
 * Small additive field wrapper for editors that already read an asset id input
 * on save. The selected id is written to the existing control and the normal
 * input/change events are dispatched so current state logic stays unchanged.
 */
export function mediaAssetPickerField(
  input: HTMLInputElement | HTMLSelectElement,
  options: MediaAssetFieldOptions,
): HTMLElement {
  const button = actionButton(
    options.pickerLabel ?? trAdmin('Choisir dans la médiathèque'),
    () => {
      const picker = window.openMediaPicker
      if (typeof picker !== 'function') return
      const originalLabel = button.textContent
      button.disabled = true
      button.setAttribute('aria-busy', 'true')
      void picker({
        kind: options.kind ?? 'image',
        title: options.pickerTitle ?? trAdmin('Choisir un média'),
      })
        .then((assetId) => {
          if (!assetId) return
          if (input instanceof HTMLSelectElement) {
            let option = Array.from(input.options).find((entry) => entry.value === assetId)
            if (!option) {
              option = el('option', { attrs: { value: assetId }, text: `${assetId} — sélectionné` })
              input.append(option)
            }
            input.value = assetId
            input.dispatchEvent(new Event('change', { bubbles: true }))
            return
          }
          input.value = assetId
          input.dispatchEvent(new Event('input', { bubbles: true }))
          input.dispatchEvent(new Event('change', { bubbles: true }))
        })
        .catch(() => {
          // The picker already reports its own failures; leave the current value untouched.
        })
        .finally(() => {
          button.disabled = false
          button.removeAttribute('aria-busy')
          button.textContent = originalLabel
        })
    },
    'button secondary small media-asset-picker',
  )

  const row = el('div', { className: 'media-asset-row' }, [input, button])
  const inputId = input.id || `media-asset-${crypto.randomUUID()}`
  input.id = inputId
  return el(
    'div',
    {
      className: 'field media-asset-field',
      attrs: options.dataAttr ? { 'data-media-asset-field': options.dataAttr } : {},
    },
    [
      el('label', { className: 'field-label', text: options.label, attrs: { for: inputId } }),
      row,
      options.hint ? el('span', { className: 'field-hint', text: options.hint }) : null,
    ],
  )
}

export function showPageError(error: unknown, container: HTMLElement, retry?: () => void, customDict?: AdminUiDictionary): void {
  const dict = customDict ?? getActiveAdminDict()
  container.replaceChildren()
  const panel = document.createElement('div')
  panel.className = 'error-panel'
  const strong = document.createElement('strong')
  const failure = error instanceof AdminApiError ? error : null
  strong.textContent =
    failure?.status === 401 || failure?.status === 403
      ? dict.common.sessionRenewTitle
      : dict.common.actionFailedTitle
  const text = document.createElement('p')
  text.textContent = error instanceof Error ? error.message : dict.common.unknownError
  panel.append(strong, text)
  if (failure?.logoutUrl) {
    const link = document.createElement('a')
    link.href = failure.logoutUrl
    link.textContent = dict.common.reconnectAccess
    link.className = 'inline-link'
    panel.append(link)
  }
  if (retry) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'button secondary'
    button.textContent = dict.common.retry
    button.addEventListener('click', retry)
    panel.append(button)
  }
  container.append(panel)
}
