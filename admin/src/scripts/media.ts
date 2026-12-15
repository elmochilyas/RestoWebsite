import { trAdmin } from '../lib/i18n'
import {
  AdminApiError,
  apiGet,
  apiMutate,
  formatDate,
  mediaBytesUrl,
  showPageError,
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
  isVideoFile,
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

function required<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error(`Élément introuvable: ${selector}`)
  return node
}

const statusRoot = required<HTMLElement>('[data-media-status]')
const capabilityRoot = required<HTMLElement>('[data-media-capability-notice]')
const usageRoot = required<HTMLElement>('[data-media-usage]')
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
  return `${Math.round((1 - asset.byteSize / asset.originalByteSize) * 100)} % plus léger`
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

function renderGrid(): void {
  gridRoot.replaceChildren()
  countRoot.textContent = `${items.length} média(s) affiché(s) sur ${total}`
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
        el('span', { className: 'list-row-meta', text: `Ajouté le ${formatDate(asset.createdAt)}` }),
        el('span', { className: 'list-row-meta', text: optimizationLabel(asset) }),
        el('div', { className: 'media-card-badges' }, [
          statusChip(asset.status),
          provenanceBadge(asset),
          el('span', { className: 'state-chip', text: `${asset.referenceCount} usage(s)` }),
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
    el('span', { className: 'publication-version', text: `${usage.totalAssets} média(s)` }),
    el('span', { className: 'publication-detail', text: `${usage.stagingAssets} privé(s) · ${usage.publishedAssets} publié(s) · ${usage.archivedAssets} archivé(s)` }),
    el('span', { className: 'publication-detail', text: `${formatMediaBytes(usage.trackedBytes)} suivis · ${usage.unusedAssets} sans usage` }),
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
  const localizedInputs = {
    en: {
      alt: textInput(detail.translations?.en?.altText ?? '', { maxLength: 500 }),
      caption: el('textarea', { className: 'input', attrs: { rows: '2', maxlength: '1000' } }),
    },
    ar: {
      alt: textInput(detail.translations?.ar?.altText ?? '', { maxLength: 500 }),
      caption: el('textarea', { className: 'input', attrs: { rows: '2', maxlength: '1000' } }),
    },
  }
  localizedInputs.en.caption.value = detail.translations?.en?.caption ?? ''
  localizedInputs.ar.caption.value = detail.translations?.ar?.caption ?? ''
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
    el('p', { className: 'list-row-meta', text: `Ajouté le ${formatDate(detail.createdAt)} · version ${detail.version}` }),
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
    () => void saveDetail(detail.id, detail.version, title, alt, decorative, caption, provenance, owner, localizedInputs),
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
      el('label', { className: 'field' }, [el('span', { className: 'field-label', text: 'Texte alternatif (EN)' }), localizedInputs.en.alt]),
      el('label', { className: 'field' }, [el('span', { className: 'field-label', text: 'Caption (EN)' }), localizedInputs.en.caption]),
      el('label', { className: 'field' }, [el('span', { className: 'field-label', text: 'النص البديل (AR)' }), localizedInputs.ar.alt]),
      el('label', { className: 'field' }, [el('span', { className: 'field-label', text: 'التعليق (AR)' }), localizedInputs.ar.caption]),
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
  localizedInputs: Record<'en' | 'ar', { alt: HTMLInputElement; caption: HTMLTextAreaElement }>,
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
      translations: {
        en: { altText: localizedInputs.en.alt.value.trim(), caption: localizedInputs.en.caption.value.trim() },
        ar: { altText: localizedInputs.ar.alt.value.trim(), caption: localizedInputs.ar.caption.value.trim() },
      },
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
    const videoFile = isVideoFile(file)
    const value = videoFile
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
    if (videoFile) renderVideoPreview(value)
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

function resetUploadPanel(options: { clearSourceInputs?: boolean } = {}): void {
  const clearSourceInputs = options.clearSourceInputs ?? true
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
  if (clearSourceInputs) {
    fileInput.value = ''
    replaceInput.value = ''
  }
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
  // Keep the selected file visible while browser-side preparation runs. The
  // previous implementation cleared the native input before assigning the
  // file to sourceFile, making a successful selection look like a no-op.
  resetUploadPanel({ clearSourceInputs: false })
  const request = sourceRequest
  sourceFile = file
  replaceMode = isReplace
  replaceFamilyId = familyId
  if (!uploadsAvailable) {
    setStatus(trAdmin('Le dépôt de fichiers est indisponible sur ce serveur.'), 'error')
    return
  }
  try {
    if (isVideoFile(file)) {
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
    setStatus(replaceMode
      ? trAdmin('Nouvelle version de la même famille ajoutée en brouillon. Publiez-la pour le rendre visible sur le site.')
      : trAdmin('Média ajouté en brouillon. Publiez-le pour le rendre visible sur le site.'), 'success')
    resetUploadPanel()
    await loadLibrary(true)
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
    setStatus(trAdmin('Médiathèque chargée. Les modifications restent privées jusqu’à la publication.'), 'success')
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
function handleSourceSelection(): void {
  const file = fileInput.files?.[0]
  if (file && file !== sourceFile) void selectSource(file)
}
fileInput.addEventListener('input', handleSourceSelection)
fileInput.addEventListener('change', handleSourceSelection)
function handleReplacementSelection(): void {
  const file = replaceInput.files?.[0]
  if (file && file !== sourceFile) {
    const familyId = replaceFamilyId
    setStatus(trAdmin('Nouvelle version de la même famille en cours de préparation.'), 'info')
    void selectSource(file, true, familyId)
  }
}
replaceInput.addEventListener('input', handleReplacementSelection)
replaceInput.addEventListener('change', handleReplacementSelection)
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
