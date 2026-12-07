import { trAdmin } from '../lib/i18n'
import {
  AdminApiError,
  apiGet,
  apiMutate,
  formatDate,
  mediaBytesUrl,
  showPageError,
  type AdminContentBlock,
  type AdminContentFlavor,
  type AdminContentGalleryItem,
  type AdminContentSeoPage,
  type AdminContentState,
  type AdminDishDetail,
  type AdminDishSummary,
  type AdminMenuPage,
  type AdminMeView,
  type MediaAssetView,
  type MediaCrop,
  type MediaLibraryItem,
  type MediaListResult,
  type MediaPurpose,
  type MediaProvenance,
  type MediaUsageSummary,
} from '../lib/api-client'
import { detectAdminMediaCapabilities, mediaCapabilityMessages, type AdminMediaCapabilities } from '../lib/capabilities'
import { actionButton, el, statusBanner, textInput } from '../lib/dom'
import {
  createCropEditor,
  defaultCrop,
  formatMediaBytes,
  loadDecodedImageForCrop,
  prepareImageUpload,
  prepareVideoUpload,
  uploadAndFinalize,
  type CropEditor,
  type DecodedImage,
  type PreparedUpload,
  type ProcessingProgress,
} from '../lib/media-processing'
import { openMediaPicker } from './media-picker'

interface MediaFilters {
  q: string
  kind: 'all' | 'image' | 'video'
  status: 'all' | 'staging' | 'published' | 'archived'
  provenance: 'all' | MediaProvenance
  sort: 'newest' | 'oldest' | 'name' | 'size'
}

type MediaPlacementKind = 'block' | 'flavor' | 'gallery' | 'dish' | 'seo'

interface MediaPlacement {
  kind: MediaPlacementKind
  id: string
  section: string
  subsection?: string
  label: string
  helper: string
  assetId: string | null
  canRemove: boolean
  block?: AdminContentBlock
  flavor?: AdminContentFlavor
  gallery?: AdminContentGalleryItem
  dish?: AdminDishSummary
  seo?: AdminContentSeoPage
}

interface WebsiteMediaState {
  content: AdminContentState
  menu: AdminMenuPage
}

function required<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error(`Required element not found: ${selector}`)
  return node
}

const statusRoot = required<HTMLElement>('[data-media-status]')
const capabilityRoot = required<HTMLElement>('[data-media-capability-notice]')
const usageRoot = required<HTMLElement>('[data-media-usage]')
const sectionsRoot = required<HTMLElement>('[data-media-sections]')
const targetRoot = required<HTMLElement>('[data-media-target]')
const searchInput = required<HTMLInputElement>('[data-media-search]')
const kindFilter = required<HTMLSelectElement>('[data-media-kind]')
const statusFilter = required<HTMLSelectElement>('[data-media-status-filter]')
const provenanceFilter = required<HTMLSelectElement>('[data-media-provenance]')
const sortFilter = required<HTMLSelectElement>('[data-media-sort]')
const reloadButton = required<HTMLButtonElement>('[data-media-reload]')
const pickerDemoButton = required<HTMLButtonElement>('[data-media-picker-demo]')
const pickerResult = required<HTMLElement>('[data-media-picker-result]')
const gridRoot = required<HTMLElement>('[data-media-grid]')
const countRoot = required<HTMLElement>('[data-media-count]')
const loadMoreButton = required<HTMLButtonElement>('[data-media-load-more]')
const sentinel = required<HTMLElement>('[data-media-sentinel]')
const detailRoot = required<HTMLElement>('[data-media-detail]')

const fileInput = required<HTMLInputElement>('[data-media-file]')
const purposeInput = required<HTMLSelectElement>('[data-media-purpose]')
const titleInput = required<HTMLInputElement>('[data-media-title]')
const altInput = required<HTMLInputElement>('[data-media-alt]')
const decorativeInput = required<HTMLInputElement>('[data-media-decorative]')
const captionInput = required<HTMLTextAreaElement>('[data-media-caption]')
const originInput = required<HTMLSelectElement>('[data-media-origin]')
const ownerInput = required<HTMLInputElement>('[data-media-owner]')
const cropRoot = required<HTMLElement>('[data-media-crop]')
const videoPreviewRoot = required<HTMLElement>('[data-media-video-preview]')
const sizeReportRoot = required<HTMLElement>('[data-media-size-report]')
const progressRoot = required<HTMLElement>('[data-media-progress]')
const submitButton = required<HTMLButtonElement>('[data-media-upload-submit]')
const cancelButton = required<HTMLButtonElement>('[data-media-upload-cancel]')
const replaceInput = required<HTMLInputElement>('[data-media-replace-file]')

const capabilities: AdminMediaCapabilities = detectAdminMediaCapabilities()
const filters: MediaFilters = { q: '', kind: 'all', status: 'all', provenance: 'all', sort: 'newest' }

let items: MediaLibraryItem[] = []
let nextCursor: string | null = null
let total = 0
let loadingList = false
let listRequest = 0
let detailRequest = 0
let sourceRequest = 0
let uploadsAvailable = false
let selectedDetail: MediaAssetView | null = null
let sourceFile: File | null = null
let replaceMode = false
let replaceFamilyId: string | null = null
let prepared: PreparedUpload | null = null
let cropEditor: CropEditor | null = null
let decodedSource: DecodedImage | null = null
let posterUrl: string | null = null
let prepareToken = 0
let prepareTimer = 0
let uploadController: AbortController | null = null
let websiteMediaState: WebsiteMediaState | null = null
let selectedPlacement: MediaPlacement | null = null

function setStatus(message: string, tone: 'info' | 'success' | 'error' = 'info'): void {
  statusRoot.replaceChildren(statusBanner(message, tone))
}

function reportError(error: unknown, retry?: () => void): void {
  showPageError(error, statusRoot, retry)
}

function isConflict(error: unknown): boolean {
  return error instanceof AdminApiError && (error.status === 409 || error.code === 'CONFLICT')
}

function provenanceBadge(asset: Pick<MediaLibraryItem, 'provenance' | 'verificationStatus'>): HTMLElement {
  let label = trAdmin('Photo non vérifiée')
  let tone = 'needs-check'
  if (asset.provenance === 'illustration') {
    label = 'Illustration'
    tone = 'neutral'
  } else if (asset.provenance === 'temporary-placeholder' || asset.verificationStatus === 'generated-placeholder') {
    label = trAdmin('Image temporaire — non preuve')
    tone = 'placeholder'
  } else if (asset.provenance === 'restaurant-photo-owner-confirmed') {
    label = trAdmin('Confirmée par le propriétaire')
    tone = 'verified'
  }
  return el('span', { className: `verification-badge media-provenance ${tone}`, text: label })
}

function statusChip(status: string): HTMLElement {
  const labels: Record<string, string> = {
    staging: trAdmin('Privé'),
    published: trAdmin('Publié'),
    archived: trAdmin('Archivé'),
  }
  return el('span', { className: `state-chip ${status}`, text: labels[status] ?? status })
}

function optimizationLabel(asset: MediaLibraryItem): string {
  if (!asset.originalByteSize || !asset.byteSize) return trAdmin('Optimisation inconnue')
  if (asset.byteSize >= asset.originalByteSize) return trAdmin('Taille d’origine conservée')
  return `${Math.round((1 - asset.byteSize / asset.originalByteSize) * 100)}% smaller`
}

function thumbnail(asset: MediaLibraryItem): HTMLElement {
  const frame = el('div', { className: 'media-thumb' })
  if (asset.kind === 'video') {
    const video = el('video', {
      className: 'media-thumb-video',
      attrs: {
        muted: '',
        playsinline: '',
        preload: 'metadata',
        poster: mediaBytesUrl(asset.id, 'poster-640'),
      },
    })
    video.muted = true
    video.playsInline = true
    video.src = mediaBytesUrl(asset.id)
    frame.append(video, el('span', { className: 'media-thumb-kind', text: trAdmin('Vidéo') }))
    return frame
  }
  const image = el('img', {
    className: 'media-thumb-image',
    attrs: { loading: 'lazy', alt: '', decoding: 'async' },
  })
  const staticPlaceholder = '/media/placeholder.svg'
  const primary = asset.previewPath.startsWith('/api/') ? asset.previewPath : staticPlaceholder
  if (asset.byteSize > 0 && primary.startsWith('/api/')) {
    image.src = mediaBytesUrl(asset.id, 'image-640')
    image.addEventListener('error', () => {
      if (image.dataset.fallback === 'primary') return
      image.dataset.fallback = 'primary'
      image.src = primary
    })
  } else {
    image.src = primary
    image.addEventListener('error', () => {
      if (image.src.endsWith(staticPlaceholder)) return
      image.src = staticPlaceholder
    })
  }
  frame.append(image)
  return frame
}

function mediaId(value: unknown): string | null {
  return typeof value === 'string' && value.startsWith('media-') ? value : null
}

function blockImageId(block: AdminContentBlock): string | null {
  return mediaId((block.data as Record<string, unknown>).imageAssetId)
}

function buildWebsitePlacements(state: WebsiteMediaState): MediaPlacement[] {
  const placements: MediaPlacement[] = []
  const block = (key: string) => state.content.blocks.find((item) => item.key === key && item.locale === 'en')

  const hero = block('hero')
  if (hero) {
    placements.push({
      kind: 'block',
      id: hero.id,
      section: 'Homepage',
      label: 'Hero image',
      helper: 'The main picture at the top of the homepage.',
      assetId: blockImageId(hero),
      canRemove: true,
      block: hero,
    })
  }

  const story = block('story')
  if (story) {
    placements.push({
      kind: 'block',
      id: story.id,
      section: 'Homepage',
      label: 'Our story image',
      helper: 'The picture beside the Our story section.',
      assetId: blockImageId(story),
      canRemove: true,
      block: story,
    })
  }

  for (const flavor of state.content.flavors) {
    placements.push({
      kind: 'flavor',
      id: flavor.id,
      section: 'Homepage',
      label: `${flavor.name || flavor.id} sauce card`,
      helper: 'The picture shown on this sauce card.',
      assetId: mediaId(flavor.imageAssetId),
      canRemove: true,
      flavor,
    })
  }

  state.content.gallery.filter((item) => item.status !== 'archived').forEach((item, index) => {
    placements.push({
      kind: 'gallery',
      id: item.id,
      section: 'Homepage',
      label: `Gallery picture ${index + 1}${item.title || item.alt ? ` — ${item.title || item.alt}` : ''}`,
      helper: `Gallery position ${index + 1} on the homepage.`,
      assetId: mediaId(item.assetId),
      canRemove: true,
      gallery: item,
    })
  })

  for (const dish of state.menu.items) {
    placements.push({
      kind: 'dish',
      id: dish.id,
      section: 'Menu',
      subsection: dish.categoryName,
      label: dish.name || dish.id,
      helper: `Picture for the ${dish.categoryName} menu card.`,
      assetId: mediaId(dish.imageAssetId),
      canRemove: true,
      dish,
    })
  }

  for (const seo of state.content.seo.filter((item) => item.locale === 'en')) {
    placements.push({
      kind: 'seo',
      id: `${seo.pageId}:${seo.locale}`,
      section: 'Social sharing',
      label: `${seo.pageId === 'home' ? 'Homepage' : 'Menu'} share image`,
      helper: 'The picture shown when this page is shared online.',
      assetId: mediaId(seo.socialImageAssetId),
      canRemove: true,
      seo,
    })
  }

  return placements
}

function placementPurpose(placement: MediaPlacement): MediaPurpose {
  if (placement.kind === 'block' && placement.block?.key === 'hero') return 'hero'
  if (placement.kind === 'gallery') return 'gallery'
  if (placement.kind === 'dish') return 'menu-card'
  if (placement.kind === 'seo') return 'social'
  if (placement.kind === 'flavor') return 'featured'
  return 'general'
}

function setUploadTarget(placement: MediaPlacement | null): void {
  selectedPlacement = placement
  if (!placement) {
    targetRoot.textContent = 'Choose “Upload new” on a website area above first.'
    targetRoot.classList.remove('is-selected')
    return
  }
  purposeInput.value = placementPurpose(placement)
  targetRoot.textContent = `Uploading for: ${placement.section} → ${placement.label}`
  targetRoot.classList.add('is-selected')
}

function emptyMediaPreview(): HTMLElement {
  return el('div', { className: 'owner-media-empty-preview' }, [
    el('span', { className: 'owner-media-empty-icon', text: '+' }),
    el('span', { text: 'No picture assigned' }),
  ])
}

function renderWebsiteMedia(): void {
  sectionsRoot.replaceChildren()
  if (!websiteMediaState) {
    sectionsRoot.append(el('div', { className: 'owner-media-loading', text: 'Loading website areas…' }))
    return
  }

  const placements = buildWebsitePlacements(websiteMediaState)
  if (placements.length === 0) {
    sectionsRoot.append(el('div', { className: 'owner-media-loading', text: 'No website areas are available yet.' }))
    return
  }

  const grouped = new Map<string, MediaPlacement[]>()
  for (const placement of placements) {
    const list = grouped.get(placement.section) ?? []
    list.push(placement)
    grouped.set(placement.section, list)
  }

  for (const [section, sectionPlacements] of grouped) {
    const renderSlot = (placement: MediaPlacement): HTMLElement => {
      const asset = placement.assetId ? items.find((item) => item.id === placement.assetId) : undefined
      const preview = asset ? thumbnail(asset) : emptyMediaPreview()
      preview.classList.add('owner-media-slot-preview')
      const current = asset ? asset.title || 'Current picture' : placement.assetId ? 'Current picture' : 'No picture assigned'
      const choose = actionButton(
        asset ? 'Replace picture' : 'Choose picture',
        () => void choosePlacement(placement),
        'button primary small',
      )
      const upload = actionButton('Upload new', () => selectUploadTarget(placement), 'button secondary small')
      const actions: HTMLElement[] = [choose, upload]
      if (placement.canRemove && asset) {
        actions.push(actionButton('Remove', () => void clearPlacement(placement), 'button secondary small'))
      }
      return el('article', { className: `owner-media-slot${asset ? ' has-media' : ' is-empty'}` }, [
        preview,
        el('div', { className: 'owner-media-slot-body' }, [
          el('h4', { text: placement.label }),
          el('p', { className: 'owner-media-slot-helper', text: placement.helper }),
          el('p', { className: 'owner-media-slot-current', text: current }),
          el('div', { className: 'owner-media-slot-actions' }, actions),
        ]),
      ])
    }
    const content: HTMLElement[] = []
    if (section === 'Menu') {
      const menuGroups = new Map<string, MediaPlacement[]>()
      for (const placement of sectionPlacements) {
        const key = placement.subsection || 'Other dishes'
        const list = menuGroups.get(key) ?? []
        list.push(placement)
        menuGroups.set(key, list)
      }
      let groupIndex = 0
      for (const [category, categoryPlacements] of menuGroups) {
        const groupGrid = el('div', { className: 'owner-media-slot-grid' })
        for (const placement of categoryPlacements) groupGrid.append(renderSlot(placement))
        const group = el('details', { className: 'owner-media-menu-group' }) as HTMLDetailsElement
        group.open = groupIndex === 0
        group.append(
          el('summary', {}, [
            el('strong', { text: category }),
            el('span', { className: 'list-row-meta', text: `${categoryPlacements.length} dish(es)` }),
          ]),
          groupGrid,
        )
        content.push(group)
        groupIndex += 1
      }
    } else {
      const grid = el('div', { className: 'owner-media-slot-grid' })
      for (const placement of sectionPlacements) grid.append(renderSlot(placement))
      content.push(grid)
    }
    sectionsRoot.append(
      el('section', { className: 'owner-media-area' }, [
        el('div', { className: 'owner-media-area-head' }, [
          el('h4', { text: section }),
          el('span', { className: 'list-row-meta', text: `${sectionPlacements.length} place(s)` }),
        ]),
        ...content,
      ]),
    )
  }
}

async function loadWebsiteMedia(): Promise<void> {
  const [contentResult, menuResult] = await Promise.allSettled([
    apiGet<AdminContentState>('/api/content?locale=en'),
    apiGet<AdminMenuPage>('/api/menu?locale=en&perPage=100&page=1'),
  ])
  if (contentResult.status === 'fulfilled' && menuResult.status === 'fulfilled') {
    websiteMediaState = { content: contentResult.value, menu: menuResult.value }
    renderWebsiteMedia()
    return
  }
  websiteMediaState = null
  sectionsRoot.replaceChildren(
    el('div', { className: 'owner-media-loading', text: 'Website areas could not be loaded. Refresh and try again.' }),
  )
}

async function persistPlacement(placement: MediaPlacement, assetId: string | null): Promise<void> {
  if (placement.kind === 'block' && placement.block) {
    await apiMutate('PATCH', `/api/content/blocks/${encodeURIComponent(placement.block.id)}`, {
      blockKey: placement.block.key,
      expectedVersion: placement.block.version,
      data: { ...placement.block.data, imageAssetId: assetId },
    })
    return
  }
  if (placement.kind === 'flavor' && placement.flavor) {
    await apiMutate('PATCH', `/api/content/flavors/${encodeURIComponent(placement.flavor.id)}`, {
      expectedVersion: placement.flavor.version,
      sortOrder: placement.flavor.sortOrder,
      imageAssetId: assetId,
      translations: {
        en: {
          name: placement.flavor.name,
          tagline: placement.flavor.tagline,
          imageAlt: placement.flavor.imageAlt,
        },
      },
    })
    return
  }
  if (placement.kind === 'gallery' && placement.gallery) {
    if (!assetId) {
      await apiMutate('POST', `/api/content/gallery/${encodeURIComponent(placement.gallery.id)}/archive`, {
        expectedVersion: placement.gallery.version,
      })
      return
    }
    await apiMutate('PATCH', `/api/content/gallery/${encodeURIComponent(placement.gallery.id)}`, {
      expectedVersion: placement.gallery.version,
      assetId,
      aspect: placement.gallery.aspect,
      layoutRole: placement.gallery.layoutRole,
      objectPosition: placement.gallery.objectPosition,
      zoom: placement.gallery.zoom,
      kind: placement.gallery.kind,
      sortOrder: placement.gallery.sortOrder,
      translations: {
        en: {
          altText: placement.gallery.alt,
          caption: placement.gallery.caption,
          title: placement.gallery.title,
          subtitle: placement.gallery.subtitle,
        },
      },
    })
    return
  }
  if (placement.kind === 'dish' && placement.dish) {
    const detail = await apiGet<AdminDishDetail>(`/api/menu/${encodeURIComponent(placement.dish.id)}`)
    await apiMutate('PATCH', `/api/dishes/${encodeURIComponent(placement.dish.id)}`, {
      expectedVersion: detail.item.version,
      categoryId: detail.item.categoryId,
      names: detail.names,
      descriptions: detail.descriptions,
      servesLabels: detail.servesLabels,
      badges: detail.badges,
      sortOrder: detail.item.sortOrder,
      isAvailable: detail.item.isAvailable,
      portionCount: detail.item.portionCount,
      imageAssetId: assetId,
    })
    return
  }
  if (placement.kind === 'seo' && placement.seo) {
    await apiMutate('PATCH', '/api/content/seo', {
      pageId: placement.seo.pageId,
      locale: placement.seo.locale,
      expectedVersion: placement.seo.version,
      metaTitle: placement.seo.metaTitle,
      metaDescription: placement.seo.metaDescription,
      canonicalPath: placement.seo.canonicalPath,
      robots: placement.seo.robots,
      socialTitle: placement.seo.socialTitle ?? '',
      socialDescription: placement.seo.socialDescription ?? '',
      socialImageAssetId: assetId,
    })
  }
}

async function assignPlacement(placement: MediaPlacement, assetId: string | null): Promise<void> {
  setStatus(assetId ? 'Saving this picture to the website area…' : 'Removing this picture from the website area…')
  try {
    await persistPlacement(placement, assetId)
    await loadLibrary(true)
    await loadWebsiteMedia()
    setStatus(assetId ? 'Picture assigned to the website area.' : 'Picture removed from the website area.', 'success')
  } catch (error) {
    reportError(error, () => void assignPlacement(placement, assetId))
  }
}

async function choosePlacement(placement: MediaPlacement): Promise<void> {
  const id = await openMediaPicker({
    kind: 'image',
    title: `${placement.assetId ? 'Replace' : 'Choose'} picture for ${placement.section} — ${placement.label}`,
  })
  if (id) await assignPlacement(placement, id)
}

async function clearPlacement(placement: MediaPlacement): Promise<void> {
  if (!placement.assetId || !placement.canRemove) return
  if (!window.confirm(`Remove the picture from “${placement.section} — ${placement.label}”?`)) return
  await assignPlacement(placement, null)
}

function selectUploadTarget(placement: MediaPlacement): void {
  setUploadTarget(placement)
  targetRoot.closest('section')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  fileInput.click()
}

function renderGrid(): void {
  gridRoot.replaceChildren()
  countRoot.textContent = `${items.length} media item(s) shown out of ${total}`
  if (items.length === 0) {
    gridRoot.append(
      el('div', { className: 'empty-state' }, [
        el('div', {}, [
          el('strong', { text: trAdmin('Aucun média à afficher') }),
          el('span', { text: trAdmin('Modifiez les filtres ou ajoutez un fichier pour commencer.') }),
        ]),
      ]),
    )
  }
  for (const asset of items) {
    const card = el('article', {
      className: `media-card${asset.id === selectedDetail?.id ? ' is-selected' : ''}${asset.status === 'archived' ? ' is-archived' : ''}`,
      attrs: { 'data-media-card': asset.id },
    })
    const details = actionButton(trAdmin('Voir le détail'), () => void openDetail(asset.id), 'button secondary small')
    details.setAttribute('data-media-card-open', asset.id)
    const dimensions = asset.width && asset.height ? `${asset.width} × ${asset.height}` : trAdmin('Dimensions inconnues')
    const duration = asset.durationMs ? ` · ${Math.round(asset.durationMs / 1000)} s` : ''
    card.append(
      thumbnail(asset),
      el('div', { className: 'media-card-body' }, [
        el('div', { className: 'media-card-title', text: asset.title || asset.id }),
        el('span', {
          className: 'list-row-meta',
          text: `${asset.kind === 'video' ? trAdmin('Vidéo') : 'Image'} · ${dimensions}${duration} · ${formatMediaBytes(asset.byteSize)}`,
        }),
        el('span', { className: 'list-row-meta', text: `Added ${formatDate(asset.createdAt)}` }),
        el('span', { className: 'list-row-meta', text: optimizationLabel(asset) }),
        el('div', { className: 'media-card-badges' }, [
          statusChip(asset.status),
          provenanceBadge(asset),
          el('span', { className: 'state-chip', text: `${asset.referenceCount} use(s)` }),
        ]),
        details,
      ]),
    )
    gridRoot.append(card)
  }
  loadMoreButton.disabled = !nextCursor || loadingList
  loadMoreButton.textContent = nextCursor ? trAdmin('Charger plus de médias') : trAdmin('Tous les médias sont affichés')
}

async function loadLibrary(reset: boolean): Promise<boolean> {
  if (!reset && (loadingList || !nextCursor)) return false
  const request = ++listRequest
  loadingList = true
  loadMoreButton.disabled = true
  try {
    const params = new URLSearchParams({
      q: filters.q,
      kind: filters.kind,
      status: filters.status,
      provenance: filters.provenance,
      sort: filters.sort,
      limit: '24',
      cursor: reset ? '' : nextCursor ?? '',
    })
    const page = await apiGet<MediaListResult>(`/api/media?${params.toString()}`)
    if (request !== listRequest) return false
    const known = new Set(items.map((item) => item.id))
    items = reset ? page.items : [...items, ...page.items.filter((item) => !known.has(item.id))]
    nextCursor = page.nextCursor
    total = page.total
    renderGrid()
    return true
  } catch (error) {
    if (request === listRequest) reportError(error, () => void loadLibrary(true))
    return false
  } finally {
    if (request === listRequest) {
      loadingList = false
      loadMoreButton.disabled = !nextCursor
    }
  }
}

function renderUsage(usage: MediaUsageSummary): void {
  usageRoot.replaceChildren(
    el('span', { className: 'publication-version', text: `${usage.totalAssets} media item(s)` }),
    el('span', { className: 'publication-detail', text: `${usage.stagingAssets} private · ${usage.publishedAssets} published · ${usage.archivedAssets} archived` }),
    el('span', { className: 'publication-detail', text: `${formatMediaBytes(usage.trackedBytes)} tracked · ${usage.unusedAssets} unused` }),
  )
}

function renderCapabilities(me: AdminMeView | null): void {
  uploadsAvailable = me?.capabilities?.mediaUploads === 'available'
  const messages = mediaCapabilityMessages(capabilities)
  if (!uploadsAvailable) {
    messages.push(trAdmin('Le dépôt de fichiers est indisponible sur ce serveur. La consultation de la médiathèque reste accessible.'))
  }
  capabilityRoot.replaceChildren(
    el('div', { className: 'notice' }, messages.map((message) => el('span', { className: 'media-capability-line', text: message }))),
  )
  const blocked = !uploadsAvailable || !capabilities.hasCanvas2D
  fileInput.disabled = blocked
  submitButton.disabled = blocked || !prepared
}

function selectControl(value: string, options: Array<{ value: string; label: string }>): HTMLSelectElement {
  const select = el('select', { className: 'input' })
  for (const option of options) {
    select.append(el('option', { attrs: { value: option.value }, text: option.label }))
  }
  select.value = value
  return select
}

function provenanceOptions(): Array<{ value: string; label: string }> {
  return [
    { value: 'illustration', label: 'Illustration' },
    { value: 'restaurant-photo-unverified', label: trAdmin('Photo du restaurant — non vérifiée') },
    { value: 'restaurant-photo-owner-confirmed', label: trAdmin('Photo du restaurant — confirmée par le propriétaire') },
    { value: 'temporary-placeholder', label: trAdmin('Image temporaire') },
  ]
}

function renderDetail(detail: MediaAssetView): void {
  selectedDetail = detail
  detailRoot.hidden = false
  const title = textInput(detail.title, { maxLength: 200 })
  const alt = textInput(detail.altText, { maxLength: 500 })
  const caption = el('textarea', { className: 'input', attrs: { rows: '2', maxlength: '1000' } })
  caption.value = detail.caption
  const decorative = el('input', { type: 'checkbox' })
  decorative.checked = detail.decorative
  const provenance = selectControl(detail.provenance, provenanceOptions())
  const owner = el('input', { type: 'checkbox' })
  owner.checked = detail.provenance === 'restaurant-photo-owner-confirmed'
  const ownerLabel = el('label', { className: 'checkbox' }, [
    owner,
    el('span', { text: trAdmin('Je confirme personnellement que cette photo représente le restaurant') }),
  ])

  function syncOwner(): void {
    const needs = provenance.value === 'restaurant-photo-owner-confirmed'
    owner.disabled = !needs
    if (!needs) owner.checked = false
  }
  provenance.addEventListener('change', syncOwner)
  alt.addEventListener('input', syncOwner)
  syncOwner()

  const meta = el('div', { className: 'media-detail-meta' }, [
    el('p', { className: 'list-row-meta', text: `${detail.kind === 'video' ? trAdmin('Vidéo') : 'Image'} · ${detail.width ?? '?'} × ${detail.height ?? '?'} · ${formatMediaBytes(detail.byteSize)}` }),
    el('p', { className: 'list-row-meta', text: `Added ${formatDate(detail.createdAt)} · version ${detail.version}` }),
    el('div', { className: 'media-card-badges' }, [statusChip(detail.status), provenanceBadge(detail)]),
  ])

  const preview = el('div', { className: 'media-detail-preview' })
  if (detail.kind === 'video') {
    const video = el('video', {
      className: 'media-detail-video',
      attrs: { controls: '', playsinline: '', preload: 'metadata', poster: mediaBytesUrl(detail.id, 'poster-640') },
    })
    video.controls = true
    video.src = mediaBytesUrl(detail.id)
    preview.append(video)
  } else {
    const image = el('img', { className: 'media-detail-image', attrs: { alt: detail.decorative ? '' : detail.altText } })
    const primary = mediaBytesUrl(detail.id)
    image.src = mediaBytesUrl(detail.id, 'image-640')
    image.addEventListener('error', () => {
      if (image.dataset.fallback === 'primary') return
      image.dataset.fallback = 'primary'
      image.src = primary
    })
    preview.append(image)
  }

  const fileList = el('ul', { className: 'issue-list' })
  for (const file of detail.files) {
    fileList.append(
      el('li', { attrs: { 'data-media-file': file.role } }, [
        el('strong', { text: `${file.role}${file.isPrimary ? trAdmin(' · principal') : ''}` }),
        el('span', {
          className: 'list-row-meta',
          text: `${file.kind} · ${file.width ?? '?'} × ${file.height ?? '?'} · ${file.mimeType} · ${formatMediaBytes(file.byteSize)}`,
        }),
      ]),
    )
  }

  const usageList = el('ul', { className: 'issue-list' })
  if (detail.references.length === 0) {
    usageList.append(el('li', { text: trAdmin('Aucun usage enregistré pour le moment.') }))
  }
  for (const reference of detail.references) {
    usageList.append(
      el('li', { text: `${reference.type} · ${reference.surface} · champ ${reference.field}` }),
    )
  }

  const revisions = el('ul', { className: 'issue-list' })
  for (const revision of detail.revisions.slice(0, 5)) {
    revisions.append(
      el('li', { text: `${revision.action} · ${revision.actorEmail} · ${formatDate(revision.createdAt)}` }),
    )
  }

  const save = actionButton(
    trAdmin('Enregistrer les modifications'),
    () => void saveDetail(detail.id, detail.version, title, alt, decorative, caption, provenance, owner),
    'button primary small',
  )
  save.setAttribute('data-media-detail-save', detail.id)
  const rename = actionButton(trAdmin('Renommer'), () => title.focus(), 'button secondary small')
  const replace = actionButton(trAdmin('Remplacer (nouvelle version de la même famille)'), () => {
    if (!uploadsAvailable) {
      setStatus(trAdmin('Le dépôt de fichiers est indisponible sur ce serveur.'), 'error')
      return
    }
    replaceFamilyId = detail.familyId
    replaceMode = true
    replaceInput.click()
    setStatus(trAdmin('Préparation d’une nouvelle version de la même famille de médias.'), 'info')
  }, 'button secondary small')
  replace.setAttribute('data-media-replace', detail.id)
  replace.title = trAdmin('Crée une nouvelle version immuable dans la même famille ; les utilisations existantes restent inchangées.')
  const close = actionButton('Fermer', closeDetail, 'button secondary small')
  close.setAttribute('data-media-detail-close', '')

  const archive = actionButton(
    detail.status === 'archived' ? 'Restaurer' : 'Archiver',
    () => void runAction(detail, detail.status === 'archived' ? 'restore' : 'archive'),
    'button secondary small',
  )
  const remove = actionButton(trAdmin('Supprimer définitivement'), () => void runAction(detail, 'delete'), 'button danger small')
  const revoke =
    detail.status === 'archived' && !detail.revokedAt
      ? actionButton(trAdmin('Révoquer l’accès public'), () => void runAction(detail, 'revoke'), 'button danger small')
      : null
  if (revoke) {
    revoke.title = trAdmin('Supprime les objets publics et purge leurs URL immuables. Les copies déjà téléchargées ne peuvent pas être effacées.')
  }

  detailRoot.replaceChildren(
    el('div', { className: 'card-head' }, [el('h3', { text: trAdmin('Détail du média') }), close]),
    preview,
    meta,
    el('div', { className: 'form-grid' }, [
      el('label', { className: 'field' }, [el('span', { className: 'field-label', text: 'Titre' }), title]),
      el('label', { className: 'field' }, [
        el('span', { className: 'field-label', text: trAdmin('Texte alternatif') }),
        alt,
      ]),
      el('label', { className: 'checkbox' }, [decorative, el('span', { text: trAdmin('Image décorative') })]),
      el('label', { className: 'field' }, [el('span', { className: 'field-label', text: trAdmin('Légende') }), caption]),
      el('label', { className: 'field' }, [el('span', { className: 'field-label', text: 'Origine' }), provenance]),
      ownerLabel,
    ]),
    el('div', { className: 'form-actions' }, [save, rename, replace]),
    el('div', { className: 'nested-card' }, [
      el('h4', { className: 'section-title', text: trAdmin('Fichiers disponibles') }),
      fileList,
    ]),
    el('div', { className: 'nested-card' }, [
      el('h4', { className: 'section-title', text: 'Utilisations' }),
      usageList,
    ]),
    el('div', { className: 'nested-card' }, [
      el('h4', { className: 'section-title', text: trAdmin('Dernières modifications') }),
      revisions,
    ]),
    el('div', { className: 'form-actions' }, revoke ? [archive, revoke, remove] : [archive, remove]),
  )
  renderGrid()
}

function closeDetail(): void {
  ++detailRequest
  selectedDetail = null
  replaceFamilyId = null
  detailRoot.hidden = true
  detailRoot.replaceChildren()
  renderGrid()
}

async function openDetail(id: string): Promise<void> {
  const request = ++detailRequest
  replaceFamilyId = null
  try {
    const detail = await apiGet<MediaAssetView>(`/api/media/${encodeURIComponent(id)}`)
    if (request !== detailRequest) return
    renderDetail(detail)
  } catch (error) {
    if (request === detailRequest) reportError(error, () => void openDetail(id))
  }
}

async function saveDetail(
  id: string,
  version: number,
  title: HTMLInputElement,
  alt: HTMLInputElement,
  decorative: HTMLInputElement,
  caption: HTMLTextAreaElement,
  provenance: HTMLSelectElement,
  owner: HTMLInputElement,
): Promise<void> {
  const altText = decorative.checked ? '' : alt.value.trim()
  if (!decorative.checked && !altText) {
    setStatus(trAdmin('Saisissez un texte alternatif ou marquez l’image comme décorative.'), 'error')
    return
  }
  if (provenance.value === 'restaurant-photo-owner-confirmed' && (!owner.checked || !altText)) {
    setStatus(trAdmin('La confirmation du propriétaire et un texte alternatif sont requis.'), 'error')
    return
  }
  setStatus(trAdmin('Enregistrement en cours…'))
  try {
    await apiMutate<MediaAssetView>('PATCH', `/api/media/${encodeURIComponent(id)}`, {
      expectedVersion: version,
      title: title.value,
      altText,
      decorative: decorative.checked,
      caption: caption.value,
      provenance: provenance.value,
      ownerConfirmed: owner.checked,
    })
    setStatus(trAdmin('Média mis à jour en brouillon. Publiez pour le rendre visible sur le site.'), 'success')
    await openDetail(id)
    await loadLibrary(true)
  } catch (error) {
    reportError(error, isConflict(error) ? () => void openDetail(id) : () => void loadLibrary(true))
  }
}

async function runAction(detail: MediaAssetView, action: 'archive' | 'restore' | 'delete' | 'revoke'): Promise<void> {
  const messages: Record<typeof action, string> = {
    archive: trAdmin('Archiver ce média ? Il ne sera plus proposé sur le site tant qu’il ne sera pas restauré.'),
    restore: trAdmin('Restaurer ce média ? Il redeviendra un élément privé à publier.'),
    delete: trAdmin('Supprimer définitivement ce média et ses fichiers ? Cette action est irréversible.'),
    revoke: trAdmin('Révoquer définitivement l’accès public ? Les URL immuables déjà mises en cache ou téléchargées ne peuvent pas être rappelées.'),
  }
  if (!window.confirm(messages[action])) return
  setStatus(trAdmin('Action en cours…'))
  try {
    await apiMutate('POST', `/api/media/${encodeURIComponent(detail.id)}/${action}`, {
      expectedVersion: detail.version,
      reason: trAdmin('Action depuis la médiathèque'),
    })
    setStatus(
      action === 'delete'
        ? trAdmin('Média supprimé définitivement.')
        : action === 'revoke'
          ? trAdmin('Accès public révoqué et objets publics supprimés.')
          : action === 'archive'
            ? trAdmin('Média archivé.')
            : trAdmin('Média restauré.'),
      'success',
    )
    if (action === 'delete') closeDetail()
    else await openDetail(detail.id)
    await loadLibrary(true)
  } catch (error) {
    reportError(error, () => void openDetail(detail.id))
  }
}

function setProgress(progress: ProcessingProgress): void {
  progressRoot.textContent = `${progress.message} ${progress.percent} %`
}

function currentCrop(): MediaCrop {
  return cropEditor?.read() ?? defaultCrop()
}

function releasePreviewResources(): void {
  decodedSource?.release()
  decodedSource = null
  if (posterUrl) URL.revokeObjectURL(posterUrl)
  posterUrl = null
}

function syncSubmitState(): void {
  submitButton.disabled = !uploadsAvailable || !prepared || uploadController !== null
  cancelButton.disabled = uploadController === null && !prepared
}

function renderSizeReport(value: PreparedUpload | null): void {
  if (!value) {
    sizeReportRoot.replaceChildren()
    return
  }
  const totalOptimized = value.outputs.reduce((sum, output) => sum + output.byteSize, 0)
  const gain = value.originalByteSize > 0 ? Math.round((1 - totalOptimized / value.originalByteSize) * 100) : 0
  const rows = value.outputs.map((output) =>
    el('li', {
      text: `${output.role} · ${output.width ?? '?'} × ${output.height ?? '?'} · ${formatMediaBytes(output.byteSize)}`,
    }),
  )
  sizeReportRoot.replaceChildren(
    el('p', { className: 'muted', text: value.summary }),
    el('strong', {
      text: `${formatMediaBytes(value.originalByteSize)} ${trAdmin('avant')} · ${formatMediaBytes(totalOptimized)} ${trAdmin('après')} (${gain > 0 ? `${gain} ${trAdmin('% de gain')}` : trAdmin('aucun gain')})`,
    }),
    el('ul', { className: 'issue-list media-size-list' }, rows),
    el('p', {
      className: 'field-hint',
      text: trAdmin('Le fichier d’origine n’est pas téléversé. Rien n’est envoyé avant votre confirmation.'),
    }),
  )
}

function renderVideoPreview(value: PreparedUpload): void {
  videoPreviewRoot.replaceChildren()
  const poster = value.outputs.find((output) => output.role.startsWith('poster-'))
  if (!poster) return
  if (posterUrl) URL.revokeObjectURL(posterUrl)
  posterUrl = URL.createObjectURL(poster.bytes)
  const image = el('img', { className: 'media-video-poster', attrs: { alt: trAdmin('Aperçu de la vidéo') } })
  image.src = posterUrl
  videoPreviewRoot.append(
    el('div', { className: 'media-video-slot-inner' }, [
      image,
      el('span', { className: 'field-hint', text: trAdmin('Affiche générée à partir de la vidéo.') }),
    ]),
  )
}

async function prepareCurrent(showErrors = true): Promise<void> {
  if (!sourceFile) return
  const token = ++prepareToken
  prepared = null
  syncSubmitState()
  const file = sourceFile
  const crop = currentCrop()
  setProgress({ message: trAdmin('Préparation du fichier…'), percent: 5 })
  try {
    const value = file.type.toLowerCase().startsWith('video/')
      ? await prepareVideoUpload({
          file,
          purpose: purposeInput.value as MediaPurpose,
          crop,
          capabilities,
          onProgress: setProgress,
        })
      : await prepareImageUpload({
          file,
          purpose: purposeInput.value as MediaPurpose,
          crop,
          capabilities,
          sourceCanvas: decodedSource?.canvas,
          onProgress: setProgress,
        })
    if (token !== prepareToken) return
    prepared = value
    renderSizeReport(value)
    if (file.type.toLowerCase().startsWith('video/')) renderVideoPreview(value)
    setProgress({ message: trAdmin('Fichier prêt. Vous pouvez l’ajouter à la médiathèque.'), percent: 100 })
  } catch (error) {
    if (token !== prepareToken) return
    prepared = null
    renderSizeReport(null)
    setProgress({ message: '', percent: 0 })
    if (showErrors) {
      reportError(error, () => void prepareCurrent(false))
      setStatus(error instanceof Error ? error.message : trAdmin('Préparation impossible.'), 'error')
    }
  } finally {
    if (token === prepareToken) syncSubmitState()
  }
}

function schedulePrepare(): void {
  ++prepareToken
  prepared = null
  syncSubmitState()
  window.clearTimeout(prepareTimer)
  prepareTimer = window.setTimeout(() => void prepareCurrent(false), 300)
}

function resetUploadPanel(): void {
  ++sourceRequest
  prepareToken += 1
  window.clearTimeout(prepareTimer)
  sourceFile = null
  replaceMode = false
  replaceFamilyId = null
  prepared = null
  cropEditor?.destroy()
  cropEditor = null
  cropRoot.replaceChildren()
  videoPreviewRoot.replaceChildren()
  releasePreviewResources()
  renderSizeReport(null)
  progressRoot.textContent = ''
  fileInput.value = ''
  replaceInput.value = ''
  titleInput.value = ''
  altInput.value = ''
  captionInput.value = ''
  decorativeInput.checked = false
  originInput.value = 'restaurant-photo-unverified'
  ownerInput.checked = false
  ownerInput.disabled = true
  syncSubmitState()
}

async function selectSource(file: File, isReplace = false, familyId: string | null = null): Promise<void> {
  resetUploadPanel()
  const request = sourceRequest
  sourceFile = file
  const suggestedTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ').trim()
  titleInput.value = suggestedTitle
  altInput.value = suggestedTitle
  replaceMode = isReplace
  replaceFamilyId = familyId
  if (!uploadsAvailable) {
    setStatus(trAdmin('Le dépôt de fichiers est indisponible sur ce serveur.'), 'error')
    return
  }
  try {
    if (file.type.toLowerCase().startsWith('video/')) {
      cropRoot.replaceChildren()
      await prepareCurrent()
    } else {
      const decoded = await loadDecodedImageForCrop(file, capabilities)
      if (request !== sourceRequest) {
        decoded.release()
        return
      }
      decodedSource = decoded
      cropEditor = createCropEditor({
        source: decoded.canvas,
        previewUrl: decoded.previewUrl,
        onChange: () => schedulePrepare(),
      })
      cropRoot.replaceChildren(cropEditor.node)
      await prepareCurrent()
    }
  } catch (error) {
    if (request !== sourceRequest) return
    resetUploadPanel()
    reportError(error, () => void selectSource(file, isReplace, familyId))
    setStatus(error instanceof Error ? error.message : trAdmin('Fichier refusé.'), 'error')
  }
}

function uploadMetadata(): {
  purpose: MediaPurpose
  title: string
  altText: string
  decorative: boolean
  caption: string
  provenance: MediaProvenance
  ownerConfirmed: boolean
} | null {
  if (!replaceMode && !selectedPlacement) {
    setStatus('Choose a website area before uploading a picture.', 'error')
    return null
  }
  const decorative = decorativeInput.checked
  const altText = decorative ? '' : altInput.value.trim()
  const provenance = originInput.value as MediaProvenance
  if (!decorative && !altText) {
    setStatus(trAdmin('Saisissez un texte alternatif ou marquez l’image comme décorative.'), 'error')
    return null
  }
  if (provenance === 'restaurant-photo-owner-confirmed' && (!ownerInput.checked || !altText)) {
    setStatus(trAdmin('La confirmation du propriétaire et un texte alternatif sont requis.'), 'error')
    return null
  }
  return {
    purpose: purposeInput.value as MediaPurpose,
    title: titleInput.value.trim(),
    altText,
    decorative,
    caption: captionInput.value.trim(),
    provenance,
    ownerConfirmed: ownerInput.checked,
  }
}

async function submitUpload(): Promise<void> {
  if (!prepared || !sourceFile || uploadController) return
  if (replaceMode && !replaceFamilyId) {
    setStatus(trAdmin('Famille de médias introuvable. Rouvrez le détail du média à remplacer.'), 'error')
    return
  }
  const metadata = uploadMetadata()
  if (!metadata) return
  const controller = new AbortController()
  uploadController = controller
  syncSubmitState()
  setStatus(replaceMode
    ? trAdmin('Envoi d’une nouvelle version de la même famille en cours…')
    : trAdmin('Ajout du média en cours…'))
  try {
    const asset = await uploadAndFinalize(prepared, {
      ...metadata,
      ...(replaceMode ? { familyId: replaceFamilyId ?? undefined } : {}),
      signal: controller.signal,
      onProgress: setProgress,
    })
    if (!replaceMode && selectedPlacement) {
      await persistPlacement(selectedPlacement, asset.id)
    }
    setStatus(replaceMode
      ? trAdmin('Nouvelle version de la même famille ajoutée en brouillon. Publiez-la pour le rendre visible sur le site.')
      : 'Picture added to the selected website area.', 'success')
    resetUploadPanel()
    await loadLibrary(true)
    await loadWebsiteMedia()
    if (!replaceMode) setUploadTarget(null)
    await openDetail(asset.id)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      setStatus(trAdmin('Envoi annulé. Aucun média n’a été ajouté.'), 'info')
    } else {
      reportError(error, () => void submitUpload())
    }
  } finally {
    uploadController = null
    syncSubmitState()
  }
}

function cancelUpload(): void {
  if (uploadController) {
    uploadController.abort()
    setStatus(trAdmin('Annulation demandée…'))
    return
  }
  resetUploadPanel()
  setStatus(trAdmin('Préparation annulée. Aucun fichier n’a été envoyé.'), 'info')
}

function syncOwnerRequirement(): void {
  const needs = originInput.value === 'restaurant-photo-owner-confirmed'
  ownerInput.disabled = !needs
  if (!needs) ownerInput.checked = false
}

async function copyAssetId(id: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(id)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = id
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.append(area)
    area.select()
    const copied = document.execCommand('copy')
    area.remove()
    return copied
  }
}

async function initialize(): Promise<void> {
  setStatus(trAdmin('Chargement de la médiathèque…'))
  const [meResult, usageResult] = await Promise.allSettled([
    apiGet<AdminMeView>('/api/me'),
    apiGet<MediaUsageSummary>('/api/media-usage'),
  ])
  renderCapabilities(meResult.status === 'fulfilled' ? meResult.value : null)
  if (usageResult.status === 'fulfilled') renderUsage(usageResult.value)
  if (await loadLibrary(true)) {
    await loadWebsiteMedia()
    setStatus('Media library ready.', 'success')
  }

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && nextCursor && !loadingList) void loadLibrary(false)
      },
      { rootMargin: '200px' },
    )
    observer.observe(sentinel)
  }
}

let searchDebounce = 0
searchInput.addEventListener('input', () => {
  filters.q = searchInput.value.trim()
  window.clearTimeout(searchDebounce)
  searchDebounce = window.setTimeout(() => void loadLibrary(true), 250)
})
kindFilter.addEventListener('change', () => {
  filters.kind = kindFilter.value as MediaFilters['kind']
  void loadLibrary(true)
})
statusFilter.addEventListener('change', () => {
  filters.status = statusFilter.value as MediaFilters['status']
  void loadLibrary(true)
})
provenanceFilter.addEventListener('change', () => {
  filters.provenance = provenanceFilter.value as MediaFilters['provenance']
  void loadLibrary(true)
})
sortFilter.addEventListener('change', () => {
  filters.sort = sortFilter.value as MediaFilters['sort']
  void loadLibrary(true)
})
reloadButton.addEventListener('click', () => void loadLibrary(true))
loadMoreButton.addEventListener('click', () => void loadLibrary(false))
originInput.addEventListener('change', syncOwnerRequirement)
titleInput.addEventListener('input', () => {
  altInput.value = titleInput.value.trim()
})
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0]
  if (file) void selectSource(file)
})
replaceInput.addEventListener('change', () => {
  const file = replaceInput.files?.[0]
  if (file) {
    const familyId = replaceFamilyId
    setStatus(trAdmin('Nouvelle version de la même famille en cours de préparation.'), 'info')
    void selectSource(file, true, familyId)
  }
})
submitButton.addEventListener('click', () => void submitUpload())
cancelButton.addEventListener('click', cancelUpload)
purposeInput.addEventListener('change', () => {
  if (sourceFile && !uploadController) schedulePrepare()
})
pickerDemoButton.addEventListener('click', () => {
  void (async () => {
    const id = await openMediaPicker({ kind: 'image', title: trAdmin('Choisir une image pour un plat') })
    if (!id) {
      pickerResult.textContent = trAdmin('Sélection annulée.')
      return
    }
    const copied = await copyAssetId(id)
    pickerResult.textContent = copied
      ? `Image ${id} sélectionnée et identifiant copié.`
      : `Image ${id} sélectionnée. Copie manuelle requise.`
  })()
})

void initialize()
