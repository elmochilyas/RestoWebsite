import { getActiveAdminDict, trAdmin } from '../lib/i18n'
import {
  apiGet,
  apiMutate,
  mediaAssetPickerField,
  showPageError,
  type AdminContentBlock,
  type AdminContentFlavor,
  type AdminContentGalleryItem,
  type AdminContentPendingFact,
  type AdminContentReview,
  type AdminContentSeoPage,
  type AdminContentState,
} from '../lib/api-client'
import { actionButton, checkbox, el, field, statusBanner, textInput } from '../lib/dom'

interface TitleLine {
  text: string
  accent: boolean
}

interface Row<T> {
  node: HTMLElement
  read(): T
}

interface SelectOption {
  value: string
  label: string
}

function required<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error(`Élément introuvable: ${selector}`)
  return node
}

const statusRoot = required<HTMLElement>('[data-content-status]')
const blocksRoot = required<HTMLElement>('[data-content-blocks]')
const blocksCount = required<HTMLElement>('[data-content-blocks-count]')
const flavorsRoot = required<HTMLElement>('[data-content-flavors]')
const flavorsCount = required<HTMLElement>('[data-content-flavors-count]')
const reviewsRoot = required<HTMLElement>('[data-content-reviews]')
const reviewsCount = required<HTMLElement>('[data-content-reviews-count]')
const galleryRoot = required<HTMLElement>('[data-content-gallery]')
const galleryCount = required<HTMLElement>('[data-content-gallery-count]')
const seoRoot = required<HTMLElement>('[data-content-seo]')
const seoCount = required<HTMLElement>('[data-content-seo-count]')
const pendingFactsRoot = required<HTMLElement>('[data-content-pending-facts]')
const pendingFactsCount = required<HTMLElement>('[data-content-pending-count]')
const reloadButton = required<HTMLButtonElement>('[data-content-reload]')
const translationSummaryRoot = document.querySelector<HTMLElement>('[data-translation-summary]')
const translationChecklistRoot = document.querySelector<HTMLElement>('[data-translation-checklist]')
const selectUnreviewedButton = document.querySelector<HTMLButtonElement>('[data-translation-select-unreviewed]')
const approveSelectedButton = document.querySelector<HTMLButtonElement>('[data-translation-approve-selected]')
const localeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-content-locale]'))

let activeContentLocale: 'fr' | 'en' | 'ar' = 'fr'

interface LocaleTranslationSummary {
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
}

interface TranslationChecklistItem {
  entityType: string
  entityId: string
  locale: 'fr' | 'en' | 'ar'
  label: string
  frenchPreview: string
  translatedPreview: string
  translationStatus: 'missing' | 'machine' | 'reviewed' | 'verified'
  needsReview: boolean
}

interface TranslationOverviewPayload {
  locales: LocaleTranslationSummary[]
  items: TranslationChecklistItem[]
}

const blockLabels: Record<string, string> = {
  hero: trAdmin('Section d’accueil'),
  flavors: trAdmin('Section des sauces'),
  story: trAdmin('Notre histoire'),
  gallery: trAdmin('Section galerie'),
  reviews: trAdmin('Section avis'),
  visit: trAdmin('Section visite'),
  announcement: trAdmin('Bannière d’annonce'),
  footer: trAdmin('Pied de page'),
  restaurant: trAdmin('Informations texte du restaurant'),
  'menu-heading': trAdmin('Titre de la carte'),
}

const blockOrder = [
  'hero',
  'flavors',
  'story',
  'gallery',
  'reviews',
  'visit',
  'announcement',
  'footer',
  'restaurant',
  'menu-heading',
]

function setStatus(message: string, tone: 'info' | 'success' | 'error' = 'info'): void {
  statusRoot.replaceChildren(statusBanner(message, tone))
}

function reportError(error: unknown, retry?: () => void): void {
  showPageError(error, statusRoot, retry ?? (() => void load()))
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function asRecords(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.map((item) => asObject(item)) : []
}

function asStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function asTitleLines(value: unknown): TitleLine[] {
  return asRecords(value).map((line) => ({
    text: asText(line.text),
    accent: line.accent === true,
  }))
}

function integerFrom(input: HTMLInputElement, label: string): number {
  const raw = input.value.trim()
  const value = Number(raw)
  if (!raw || !Number.isInteger(value)) throw new Error(`${label} doit être un nombre entier.`)
  return value
}

function numberFrom(input: HTMLInputElement, label: string): number {
  const raw = input.value.trim()
  const value = Number(raw)
  if (!raw || !Number.isFinite(value)) throw new Error(`${label} doit être un nombre.`)
  return value
}

function textArea(value: string, rows = 3): HTMLTextAreaElement {
  const area = el('textarea', { className: 'input', attrs: { rows: String(rows) } })
  area.value = value
  return area
}

function selectControl(value: string, options: string[] | SelectOption[]): HTMLSelectElement {
  const select = el('select', { className: 'input' })
  for (const option of options) {
    const optionValue = typeof option === 'string' ? option : option.value
    const optionLabel = typeof option === 'string' ? option : option.label
    select.append(el('option', { attrs: { value: optionValue }, text: optionLabel }))
  }
  select.value = value
  return select
}

function toggle(label: string, checked: boolean): { node: HTMLElement; input: HTMLInputElement } {
  const input = el('input', { type: 'checkbox' })
  input.checked = checked
  return {
    node: el('label', { className: 'checkbox' }, [input, el('span', { text: label })]),
    input,
  }
}

function stateBadge(status: string, hasUnpublishedChanges: boolean): HTMLElement {
  const isDraft = hasUnpublishedChanges || status === 'draft'
  const text = isDraft ? 'Brouillon' : status === 'published' ? trAdmin('Publié') : status
  return el('span', { className: `state-chip ${isDraft ? 'draft' : status}`, text })
}

function verificationBadge(status: string): HTMLElement {
  const text =
    status === 'verified' ? trAdmin('Vérifié') : status === 'needs_rechecking' ? trAdmin('À revérifier') : trAdmin('À vérifier')
  const tone = status === 'verified' ? 'verified' : 'needs-check'
  return el('span', { className: `verification-badge ${tone}`, text })
}

function repeatable<T>(
  label: string,
  initial: T[],
  create: () => T,
  renderRow: (value: T, remove: () => void) => Row<T>,
  options: { hint?: string; max?: number; addLabel?: string } = {},
): { node: HTMLElement; read(): T[] } {
  const list = el('div', { className: 'repeatable-rows' })
  const entries: Array<Row<T>> = []
  let add!: HTMLButtonElement

  function refresh(): void {
    for (const button of list.querySelectorAll<HTMLButtonElement>('[data-row-remove]')) {
      button.disabled = entries.length <= 1
    }
    add.disabled = options.max !== undefined && entries.length >= options.max
  }

  function append(value: T): void {
    let handle!: Row<T>
    const remove = (): void => {
      const index = entries.indexOf(handle)
      if (index < 0) return
      entries.splice(index, 1)
      handle.node.remove()
      refresh()
    }
    handle = renderRow(value, remove)
    entries.push(handle)
    list.append(handle.node)
    refresh()
  }

  add = actionButton(
    options.addLabel ?? trAdmin('Ajouter une ligne'),
    () => {
      if (options.max !== undefined && entries.length >= options.max) return
      append(create())
    },
    'button secondary small',
  )
  add.setAttribute('data-row-add', '')

  for (const value of initial.length > 0 ? initial : [create()]) append(value)
  refresh()

  return {
    node: el('div', { className: 'field' }, [
      el('span', { className: 'field-label', text: label }),
      list,
      add,
      options.hint ? el('span', { className: 'field-hint', text: options.hint }) : null,
    ]),
    read: () => entries.map((entry) => entry.read()),
  }
}

function titleLineRow(value: TitleLine, remove: () => void): Row<TitleLine> {
  const text = textInput(value.text)
  const accent = toggle(trAdmin('Mise en évidence'), value.accent)
  return {
    node: el('div', { className: 'repeatable-row' }, [
      field('Texte', text),
      el('div', { className: 'field-checkbox' }, [accent.node]),
      actionButton('Retirer', remove, 'button secondary small'),
    ]),
    read: () => ({ text: text.value, accent: accent.input.checked }),
  }
}

function stringRow(value: string, remove: () => void): Row<string> {
  const text = textInput(value)
  return {
    node: el('div', { className: 'repeatable-row' }, [
      field('Texte', text),
      actionButton('Retirer', remove, 'button secondary small'),
    ]),
    read: () => text.value,
  }
}

function beatRow(
  value: { id: string; title: string; body: string },
  remove: () => void,
): Row<{ id: string; title: string; body: string }> {
  const id = textInput(value.id)
  const title = textInput(value.title)
  const body = textArea(value.body, 3)
  return {
    node: el('div', { className: 'repeatable-row repeatable-row-wide' }, [
      field(trAdmin('Identifiant stable'), id, trAdmin('Conservez l’identifiant existant.')),
      field(trAdmin('Titre de l’étape'), title),
      field('Texte', body),
      actionButton('Retirer', remove, 'button secondary small'),
    ]),
    read: () => ({ id: id.value, title: title.value, body: body.value }),
  }
}

function serviceRow(
  value: { id: string; label: string },
  remove: () => void,
): Row<{ id: string; label: string }> {
  const id = textInput(value.id)
  const label = textInput(value.label)
  return {
    node: el('div', { className: 'repeatable-row' }, [
      field(trAdmin('Identifiant stable'), id, trAdmin('Conservez l’identifiant existant.')),
      field('Service', label),
      actionButton('Retirer', remove, 'button secondary small'),
    ]),
    read: () => ({ id: id.value, label: label.value }),
  }
}

function ctaFields(value: unknown, label: string): { node: HTMLElement; read(): { label: string; href: string } } {
  const data = asObject(value)
  const buttonLabel = textInput(asText(data.label))
  const href = textInput(asText(data.href))
  return {
    node: el('div', { className: 'field' }, [
      el('span', { className: 'field-label', text: label }),
      el('div', { className: 'form-grid' }, [
        field(trAdmin('Libellé du bouton'), buttonLabel),
        field('Lien', href, trAdmin('Chemin local commençant par / ou URL HTTPS.')),
      ]),
    ]),
    read: () => ({ label: buttonLabel.value, href: href.value }),
  }
}

function advancedField(values: Record<string, unknown>): { node: HTMLElement; read(): Record<string, unknown> } {
  const area = textArea(JSON.stringify(values, null, 2) ?? '{}', 6)
  return {
    node: field(
      trAdmin('Données structurées avancées'),
      area,
      trAdmin('JSON uniquement. Les champs édités ci-dessus ne doivent pas être modifiés ici.'),
    ),
    read: () => {
      const parsed: unknown = JSON.parse(area.value)
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(trAdmin('Les données structurées avancées doivent être un objet JSON.'))
      }
      return parsed as Record<string, unknown>
    },
  }
}

function renderHeading(
  data: Record<string, unknown>,
  fields: HTMLElement[],
  bind: (key: string, reader: () => unknown) => void,
): void {
  const eyebrow = textInput(asText(data.eyebrow))
  fields.push(field('Surtitre', eyebrow))
  bind('eyebrow', () => eyebrow.value)

  const hasTitleLines = Array.isArray(data.titleLines)
  const hasTitle = Array.isArray(data.title)

  if (hasTitleLines || !hasTitle) {
    const lines = repeatable(
      trAdmin('Lignes du titre'),
      asTitleLines(data.titleLines),
      () => ({ text: '', accent: false }),
      titleLineRow,
      { max: 4 },
    )
    fields.push(lines.node)
    bind('titleLines', lines.read)
  } else {
    delete data.titleLines
  }

  if (hasTitle) {
    const lines = repeatable(trAdmin('Lignes du titre (simples)'), asStrings(data.title), () => '', stringRow, { max: 4 })
    fields.push(lines.node)
    bind('title', lines.read)
  }
}

function renderBlock(block: AdminContentBlock): HTMLElement {
  const draft: Record<string, unknown> = { ...block.data }
  const fields: HTMLElement[] = []
  const readers: Array<() => void> = []
  const handled = new Set<string>()
  const bind = (key: string, reader: () => unknown): void => {
    handled.add(key)
    readers.push(() => {
      draft[key] = reader()
    })
  }

  switch (block.key) {
    case 'hero': {
      const eyebrow = textInput(asText(draft.eyebrow))
      fields.push(field('Surtitre', eyebrow))
      bind('eyebrow', () => eyebrow.value)

      const lines = repeatable(
        trAdmin('Lignes du titre'),
        asTitleLines(draft.titleLines),
        () => ({ text: '', accent: false }),
        titleLineRow,
        { max: 4 },
      )
      fields.push(lines.node)
      bind('titleLines', lines.read)

      const description = textArea(asText(draft.description), 4)
      fields.push(field('Description', description, trAdmin('20 caractères minimum.')))
      bind('description', () => description.value)

      const primary = ctaFields(draft.primaryCta, trAdmin('Appel à l’action principal'))
      fields.push(primary.node)
      bind('primaryCta', primary.read)

      const hasSecondary = draft.secondaryCta !== null && typeof draft.secondaryCta === 'object'
      const secondaryToggle = toggle(trAdmin('Afficher l’appel à l’action secondaire'), hasSecondary)
      const secondary = ctaFields(draft.secondaryCta, trAdmin('Appel à l’action secondaire'))
      fields.push(secondaryToggle.node, secondary.node)
      bind('secondaryCta', () => (secondaryToggle.input.checked ? secondary.read() : null))

      const imageAssetId = textInput(asText(draft.imageAssetId))
      fields.push(
        mediaAssetPickerField(imageAssetId, {
          label: trAdmin('Identifiant de l’image'),
          hint: trAdmin('Laissez vide pour ne pas associer d’image.'),
          pickerTitle: trAdmin('Choisir une image pour la section d’accueil'),
          dataAttr: 'hero-image',
        }),
      )
      bind('imageAssetId', () => imageAssetId.value.trim() || null)
      break
    }
    case 'flavors':
    case 'gallery':
    case 'reviews':
    case 'visit':
    case 'menu-heading':
      renderHeading(draft, fields, bind)
      break
    case 'story': {
      renderHeading(draft, fields, bind)

      const intro = textArea(asText(draft.intro), 3)
      fields.push(field('Introduction', intro))
      bind('intro', () => intro.value)

      const beats = repeatable(
        trAdmin('Étapes de l’histoire'),
        asRecords(draft.beats).map((beat) => ({
          id: asText(beat.id),
          title: asText(beat.title),
          body: asText(beat.body),
        })),
        () => ({ id: '', title: '', body: '' }),
        beatRow,
        { max: 6, addLabel: trAdmin('Ajouter une étape') },
      )
      fields.push(beats.node)
      bind('beats', beats.read)

      const statement = textInput(asText(draft.statement))
      fields.push(field(trAdmin('Phrase de conclusion'), statement))
      bind('statement', () => statement.value)

      const imageAssetId = textInput(asText(draft.imageAssetId))
      fields.push(
        mediaAssetPickerField(imageAssetId, {
          label: trAdmin('Identifiant de l’image'),
          hint: trAdmin('Laissez vide pour ne pas associer d’image à l’histoire.'),
          pickerTitle: trAdmin('Choisir une image pour notre histoire'),
          dataAttr: 'story-image',
        }),
      )
      bind('imageAssetId', () => imageAssetId.value.trim() || null)
      break
    }
    case 'announcement': {
      const enabled = toggle(trAdmin('Annonce active'), draft.enabled === true)
      fields.push(enabled.node)
      bind('enabled', () => enabled.input.checked)

      const title = textInput(asText(draft.title))
      fields.push(field('Titre', title))
      bind('title', () => title.value)

      const message = textArea(asText(draft.message), 3)
      fields.push(field('Message', message, trAdmin('Un message est requis si l’annonce est active.')))
      bind('message', () => message.value)

      const tone = selectControl(asText(draft.tone) || 'info', [
        { value: 'info', label: 'Information' },
        { value: 'warning', label: 'Avertissement' },
        { value: 'success', label: 'Confirmation' },
      ])
      fields.push(field('Ton', tone))
      bind('tone', () => tone.value)
      break
    }
    case 'footer': {
      const labels: Record<string, string> = {
        tagline: 'Signature',
        description: 'Description',
        contactDescription: trAdmin('Titre du bloc contact'),
        copyright: trAdmin('Mentions de copyright'),
      }
      for (const [key, label] of Object.entries(labels)) {
        const input = key === 'description' ? textArea(asText(draft[key]), 3) : textInput(asText(draft[key]))
        fields.push(field(label, input))
        bind(key, () => input.value)
      }
      break
    }
    case 'restaurant': {
      const services = repeatable(
        'Services',
        asRecords(draft.services).map((service) => ({ id: asText(service.id), label: asText(service.label) })),
        () => ({ id: '', label: '' }),
        serviceRow,
        { max: 8, addLabel: trAdmin('Ajouter un service') },
      )
      fields.push(services.node)
      bind('services', services.read)
      break
    }
    default:
      break
  }

  const leftovers: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(block.data)) {
    if (!handled.has(key)) leftovers[key] = value
  }
  if (Object.keys(leftovers).length > 0) {
    const advanced = advancedField(leftovers)
    fields.push(advanced.node)
    readers.push(() => {
      Object.assign(draft, advanced.read())
    })
  }

  function readData(): Record<string, unknown> {
    for (const reader of readers) reader()
    return draft
  }

  const save = actionButton(
    trAdmin('Enregistrer ce bloc'),
    () => {
      void mutate(
        () =>
          apiMutate<{ id: string }>('PATCH', `/api/content/blocks/${encodeURIComponent(block.id)}`, {
            blockKey: block.key,
            expectedVersion: block.version,
            data: readData(),
          }),
        trAdmin('Bloc enregistré en brouillon. Publiez pour le rendre visible sur le site.'),
      )
    },
    'button primary small',
  )
  save.setAttribute('data-content-block-save', block.id)

  return el('article', { className: 'content-block-card', attrs: { 'data-content-block': block.id } }, [
    el('div', { className: 'content-block-head' }, [
      el('div', {}, [
        el('h4', { className: 'content-block-title', text: blockLabels[block.key] ?? block.key }),
        el('span', { className: 'list-row-meta', text: `${block.key} · v${block.version}` }),
      ]),
      el('div', { className: 'row-actions' }, [stateBadge(block.status, block.hasUnpublishedChanges), save]),
    ]),
    el('div', { className: 'content-block-fields' }, fields),
  ])
}

function renderBlocks(blocks: AdminContentBlock[]): void {
  blocksRoot.replaceChildren()
  blocksCount.textContent = `${blocks.length} bloc(s)`
  if (blocks.length === 0) {
    blocksRoot.append(
      el('div', { className: 'empty-state' }, [
        el('div', {}, [
          el('strong', { text: trAdmin('Aucun bloc de contenu') }),
          el('span', { text: trAdmin('Les blocs du site apparaîtront ici une fois la base initialisée.') }),
        ]),
      ]),
    )
    return
  }

  const sorted = [...blocks].sort((left, right) => {
    const leftIndex = blockOrder.indexOf(left.key)
    const rightIndex = blockOrder.indexOf(right.key)
    return (
      (leftIndex < 0 ? Number.MAX_SAFE_INTEGER : leftIndex) -
        (rightIndex < 0 ? Number.MAX_SAFE_INTEGER : rightIndex) || left.id.localeCompare(right.id)
    )
  })
  for (const block of sorted) blocksRoot.append(renderBlock(block))
}

function editorShell(
  heading: string,
  meta: string,
  badge: HTMLElement,
  fields: HTMLElement[],
  actions: HTMLElement[],
  selector: string,
  id: string,
): HTMLElement {
  return el('article', { className: 'content-edit-card', attrs: { [selector]: id } }, [
    el('div', { className: 'content-edit-head' }, [
      el('div', {}, [el('strong', { text: heading }), el('span', { className: 'list-row-meta', text: meta })]),
      badge,
    ]),
    el('div', { className: 'form-grid' }, fields),
    el('div', { className: 'form-actions' }, actions),
  ])
}

function renderFlavors(items: AdminContentFlavor[]): void {
  flavorsRoot.replaceChildren()
  flavorsCount.textContent = `${items.length} sauce(s)`
  if (items.length === 0) {
    flavorsRoot.append(el('p', { className: 'muted', text: trAdmin('Aucune sauce enregistrée.') }))
    return
  }

  for (const item of items) {
    const name = textInput(item.name)
    const tagline = textInput(item.tagline)
    const imageAlt = textInput(item.imageAlt)
    const imageAssetId = textInput(item.imageAssetId ?? '')
    const sortOrder = el('input', {
      className: 'input',
      type: 'number',
      attrs: { min: '1', max: '99', step: '1' },
    })
    sortOrder.value = String(item.sortOrder)

    const save = actionButton(
      trAdmin('Enregistrer la sauce'),
      () => {
        void mutate(
          () =>
            apiMutate<{ id: string }>('PATCH', `/api/content/flavors/${encodeURIComponent(item.id)}`, {
              expectedVersion: item.version,
              sortOrder: integerFrom(sortOrder, 'L’ordre'),
              imageAssetId: imageAssetId.value.trim() || null,
              translations: { [activeContentLocale]: { name: name.value, tagline: tagline.value, imageAlt: imageAlt.value } },
            }),
          trAdmin('Sauce enregistrée en brouillon.'),
        )
      },
      'button primary small',
    )
    save.setAttribute('data-content-flavor-save', item.id)

    flavorsRoot.append(
      editorShell(
        item.name || item.id,
        `${item.id} · v${item.version}`,
        stateBadge(item.status, item.hasUnpublishedChanges),
        [
          field('Nom', name),
          field('Accroche', tagline),
          field(trAdmin('Texte alternatif de l’image'), imageAlt),
          mediaAssetPickerField(imageAssetId, {
            label: trAdmin('Identifiant de l’image'),
            pickerTitle: trAdmin('Choisir une image pour cette sauce'),
            dataAttr: 'flavor-image',
          }),
          field('Ordre', sortOrder),
        ],
        [save],
        'data-content-flavor',
        item.id,
      ),
    )
  }
}

function renderReviews(items: AdminContentReview[]): void {
  reviewsRoot.replaceChildren()
  reviewsCount.textContent = `${items.length} avis`
  if (items.length === 0) {
    reviewsRoot.append(el('p', { className: 'muted', text: trAdmin('Aucun avis enregistré.') }))
    return
  }

  for (const item of items) {
    const quote = textArea(item.quote, 3)
    const reviewer = textInput(item.reviewer)
    const topic = textInput(item.topic)
    const authorLabel = textInput(item.authorLabel)
    const sourceUrl = textInput(item.sourceUrl)
    const rating = selectControl(String(item.rating), ['1', '2', '3', '4', '5'])
    const verified = checkbox(item.isVerified, trAdmin('Vérifié'))

    const save = actionButton(
      trAdmin('Enregistrer l’avis'),
      () => {
        void mutate(
          () =>
            apiMutate<{ id: string }>('PATCH', `/api/content/reviews/${encodeURIComponent(item.id)}`, {
              expectedVersion: item.version,
              quote: quote.value,
              reviewer: reviewer.value,
              topic: topic.value,
              authorLabel: authorLabel.value,
              sourceUrl: sourceUrl.value,
              rating: Number(rating.value),
              isVerified: verified.querySelector<HTMLInputElement>('input')?.checked ?? false,
            }),
          trAdmin('Avis enregistré en brouillon.'),
        )
      },
      'button primary small',
    )
    save.setAttribute('data-content-review-save', item.id)

    reviewsRoot.append(
      editorShell(
        item.reviewer || item.id,
        `${item.locale.toUpperCase()} · ${item.id} · v${item.version}`,
        stateBadge(item.status, item.hasUnpublishedChanges),
        [
          field(trAdmin('Témoignage'), quote, trAdmin('Seules les citations existantes doivent être modifiées.')),
          field('Client', reviewer),
          field(trAdmin('Thème'), topic),
          field(trAdmin('Libellé de l’auteur'), authorLabel),
          field(trAdmin('Source HTTPS'), sourceUrl),
          field('Note', rating),
          verified,
        ],
        [save],
        'data-content-review',
        item.id,
      ),
    )
  }
}

function renderGallery(items: AdminContentGalleryItem[]): void {
  galleryRoot.replaceChildren()
  galleryCount.textContent = `${items.length} élément(s)`
  if (items.length === 0) {
    galleryRoot.append(el('p', { className: 'muted', text: trAdmin('Aucun élément de galerie enregistré.') }))
    return
  }

  const aspects = ['square', 'portrait', 'landscape']
  const layoutRoles: SelectOption[] = [
    { value: '', label: trAdmin('Aucun rôle') },
    { value: 'anchor', label: 'Anchor' },
    { value: 'portrait', label: 'Portrait' },
    { value: 'action', label: 'Action' },
    { value: 'wide', label: 'Wide' },
    { value: 'detail', label: 'Detail' },
    { value: 'support', label: 'Support' },
  ]
  const kinds: SelectOption[] = [
    { value: 'photo', label: 'Photo' },
    { value: 'video_poster', label: trAdmin('Affiche de vidéo') },
  ]

  for (const item of items) {
    const assetId = textInput(item.assetId)
    const aspect = selectControl(item.aspect, aspects)
    const layoutRole = selectControl(item.layoutRole, layoutRoles)
    const objectPosition = textInput(item.objectPosition)
    const zoom = el('input', { className: 'input', type: 'number', attrs: { min: '1', max: '2', step: '0.01' } })
    zoom.value = String(item.zoom)
    const kind = selectControl(item.kind, kinds)
    const sortOrder = el('input', { className: 'input', type: 'number', attrs: { min: '0', max: '999', step: '1' } })
    sortOrder.value = String(item.sortOrder)
    const alt = textInput(item.alt)
    const caption = textInput(item.caption)
    const title = textInput(item.title)
    const subtitle = textInput(item.subtitle)

    const save = actionButton(
      trAdmin('Enregistrer l’élément'),
      () => {
        void mutate(
          () =>
            apiMutate<{ id: string }>('PATCH', `/api/content/gallery/${encodeURIComponent(item.id)}`, {
              expectedVersion: item.version,
              assetId: assetId.value.trim(),
              aspect: aspect.value,
              layoutRole: layoutRole.value,
              objectPosition: objectPosition.value,
              zoom: numberFrom(zoom, trAdmin('Le zoom')),
              kind: kind.value,
              sortOrder: integerFrom(sortOrder, 'L’ordre'),
              translations: { [activeContentLocale]: { altText: alt.value, caption: caption.value, title: title.value, subtitle: subtitle.value } },
            }),
          trAdmin('Élément de galerie enregistré en brouillon.'),
        )
      },
      'button primary small',
    )
    save.setAttribute('data-content-gallery-save', item.id)

    galleryRoot.append(
      editorShell(
        item.title || item.alt || item.id,
        `${item.id} · v${item.version}`,
        stateBadge(item.status, item.hasUnpublishedChanges),
        [
          mediaAssetPickerField(assetId, {
            label: trAdmin('Identifiant du média'),
            pickerTitle: trAdmin('Choisir un média pour la galerie'),
            kind: 'all',
            dataAttr: 'gallery-asset',
          }),
          field('Format', aspect),
          field(trAdmin('Rôle dans la galerie'), layoutRole),
          field(trAdmin('Position de l’image'), objectPosition, trAdmin('Exemple : center 40%.')),
          field('Zoom', zoom),
          field('Type', kind),
          field('Ordre', sortOrder),
          field(trAdmin('Texte alternatif'), alt),
          field(trAdmin('Légende'), caption),
          field('Titre', title),
          field(trAdmin('Sous-titre'), subtitle),
        ],
        [save],
        'data-content-gallery-item',
        item.id,
      ),
    )
  }
}

function renderSeo(items: AdminContentSeoPage[]): void {
  seoRoot.replaceChildren()
  seoCount.textContent = `${items.length} page(s)`
  if (items.length === 0) {
    seoRoot.append(el('p', { className: 'muted', text: trAdmin('Aucune métadonnée enregistrée.') }))
    return
  }

  for (const item of items) {
    const metaTitle = textInput(item.metaTitle)
    const metaDescription = textArea(item.metaDescription, 3)
    const socialTitle = textInput(asText(item.socialTitle))
    const socialDescription = textArea(asText(item.socialDescription), 2)
    const canonicalPath = selectControl(item.canonicalPath, [
      { value: '/', label: trAdmin('Accueil ( / )') },
      { value: '/menu', label: trAdmin('Carte ( /menu )') },
    ])
    const socialImageAssetId = textInput(asText(item.socialImageAssetId))

    const previewTitle = el('div', { className: 'seo-preview-title' })
    const previewUrl = el('div', { className: 'seo-preview-url' })
    const previewDescription = el('div', { className: 'seo-preview-description' })
    const warnings = el('ul', { className: 'issue-list' })
    const preview = el('div', { className: 'nested-card seo-preview' }, [
      el('h4', { className: 'section-title', text: trAdmin('Aperçu dans les résultats de recherche') }),
      previewUrl,
      previewTitle,
      previewDescription,
      el('h5', { className: 'section-title', text: trAdmin('Points à corriger') }),
      warnings,
    ])

    const refresh = (): void => {
      previewTitle.textContent = metaTitle.value.trim() || trAdmin('Titre de la page')
      previewUrl.textContent = `periperigrill.ma${canonicalPath.value}`
      previewDescription.textContent =
        metaDescription.value.trim() || trAdmin('Ajoutez une description pour expliquer le contenu de cette page.')
      const messages: string[] = []
      if (metaTitle.value.trim().length < 10) messages.push(trAdmin('Titre SEO trop court (10 caractères minimum).'))
      if (metaTitle.value.trim().length > 160) messages.push(trAdmin('Titre SEO trop long (160 caractères maximum).'))
      if (metaDescription.value.trim().length < 40) messages.push(trAdmin('Description SEO trop courte (40 caractères minimum).'))
      if (metaDescription.value.trim().length > 320) messages.push(trAdmin('Description SEO trop longue (320 caractères maximum).'))
      if (!socialImageAssetId.value.trim()) messages.push(trAdmin('Aucune image de partage sélectionnée.'))
      warnings.replaceChildren(
        ...(messages.length === 0
          ? [el('li', { text: trAdmin('Aucun avertissement pour cette page.') })]
          : messages.map((message) => el('li', { text: message }))),
      )
    }
    for (const input of [metaTitle, metaDescription, socialImageAssetId]) {
      input.addEventListener('input', refresh)
    }
    canonicalPath.addEventListener('change', refresh)
    refresh()

    const save = actionButton(
      trAdmin('Enregistrer les métadonnées'),
      () => {
        void mutate(
          () =>
            apiMutate<{ id: string }>('PATCH', '/api/content/seo', {
              pageId: item.pageId,
              expectedVersion: item.version,
              locale: item.locale,
              metaTitle: metaTitle.value,
              metaDescription: metaDescription.value,
              canonicalPath: canonicalPath.value,
              robots: 'index, follow',
              socialTitle: socialTitle.value,
              socialDescription: socialDescription.value,
              socialImageAssetId: socialImageAssetId.value.trim() || null,
            }),
          trAdmin('Métadonnées enregistrées en brouillon.'),
        )
      },
      'button primary small',
    )
    save.setAttribute('data-content-seo-save', `${item.pageId}:${item.locale}`)

    const status = el('span', {
      className: `state-chip ${item.hasUnpublishedChanges || item.status === 'draft' ? 'draft' : item.status}`,
      text: item.hasUnpublishedChanges || item.status === 'draft' ? trAdmin('Brouillon à publier') : trAdmin('Publié'),
    })

    const card = editorShell(
      item.pageId === 'home' ? trAdmin('Accueil') : item.pageId === 'menu' ? trAdmin('Carte') : item.pageId,
      `${item.locale} · v${item.version}`,
      status,
      [
        field(trAdmin('Titre SEO'), metaTitle, trAdmin('10 à 160 caractères.')),
        field(trAdmin('Description SEO'), metaDescription, trAdmin('40 à 320 caractères.')),
        field(trAdmin('Titre de partage'), socialTitle, trAdmin('Facultatif ; reprend le titre SEO si vide.')),
        field(trAdmin('Description de partage'), socialDescription, trAdmin('Facultative ; reprend la description SEO si vide.')),
        field(trAdmin('Page canonique'), canonicalPath, trAdmin('Seules les pages publiques réelles sont autorisées.')),
        mediaAssetPickerField(socialImageAssetId, {
          label: trAdmin('Image de partage'),
          hint: trAdmin('Choisissez une photo réelle ou laissez vide pour ne pas publier d’image sociale.'),
          pickerTitle: trAdmin('Choisir l’image de partage'),
          dataAttr: 'seo-social-image',
        }),
        el('div', { className: 'field' }, [
          el('span', { className: 'field-label', text: trAdmin('Fiabilité des informations') }),
          verificationBadge(item.isVerified ? 'verified' : 'unverified'),
        ]),
        preview,
      ],
      [save],
      'data-content-seo-page',
      `${item.pageId}:${item.locale}`,
    )
    seoRoot.append(card)
  }
}

function renderPendingFacts(items: AdminContentPendingFact[]): void {
  pendingFactsRoot.replaceChildren()
  pendingFactsCount.textContent = `${items.length} point(s)`
  if (items.length === 0) {
    pendingFactsRoot.append(
      el('div', { className: 'empty-state' }, [
        el('div', {}, [
          el('strong', { text: trAdmin('Aucun point en attente') }),
          el('span', { text: trAdmin('Les informations à confirmer apparaîtront ici.') }),
        ]),
      ]),
    )
    return
  }

  const list = el('ul', { className: 'fact-list verification-list' })
  for (const fact of items) {
    list.append(
      el('li', {}, [
        el('div', { className: 'verification-row' }, [
          el('span', { className: 'fact-name', text: fact.fieldName }),
          verificationBadge(fact.status),
        ]),
        el('span', { className: 'fact-reason', text: fact.reason }),
        el('span', { className: 'list-row-meta', text: fact.id }),
      ]),
    )
  }
  pendingFactsRoot.append(list)
}

function render(state: AdminContentState): void {
  renderPendingFacts(state.pendingFacts)
  renderBlocks(state.blocks)
  renderFlavors(state.flavors)
  renderReviews(state.reviews)
  renderGallery(state.gallery)
  renderSeo(state.seo)
}

async function mutate(action: () => Promise<unknown>, successMessage: string): Promise<void> {
  setStatus(trAdmin('Enregistrement en cours…'))
  try {
    await action()
    setStatus(successMessage, 'success')
    await load()
  } catch (error) {
    reportError(error, () => void load())
  }
}

function syncApprovalButtonState(): void {
  if (!approveSelectedButton || !translationChecklistRoot) return
  const checked = translationChecklistRoot.querySelectorAll<HTMLInputElement>('input[data-translation-check]:checked').length
  approveSelectedButton.disabled = checked === 0
}

function renderTranslationManager(overview: TranslationOverviewPayload): void {
  if (translationSummaryRoot) {
    translationSummaryRoot.replaceChildren(
      ...overview.locales.map((loc) => {
        const toggleButton = loc.isDefault
          ? el('span', { className: 'state-chip published', text: trAdmin('Langue par défaut') })
          : actionButton(
              loc.isPublished ? trAdmin('Désactiver cette langue') : trAdmin('Activer cette langue'),
              () => {
                void mutate(
                  () =>
                    apiMutate('POST', '/api/translations/locale', {
                      locale: loc.locale,
                      isPublished: !loc.isPublished,
                      correlationId: crypto.randomUUID(),
                    }),
                  `${trAdmin('Langue')} ${loc.locale.toUpperCase()} ${loc.isPublished ? trAdmin('désactivée (brouillon).') : trAdmin('activée pour la prochaine publication.')}`,
                )
              },
              loc.isPublished ? 'button secondary small' : 'button primary small',
            )
        return el('article', { className: 'translation-locale-card' }, [
          el('div', { className: 'card-head' }, [
            el('strong', { text: `${loc.locale.toUpperCase()}` }),
            el('span', {
              className: `state-chip ${loc.isPublished ? 'published' : 'draft'}`,
              text: loc.isPublished ? 'Active' : 'Brouillon',
            }),
          ]),
          el('div', {
            className: 'notice',
            text: `${trAdmin('Révisées:')} ${loc.reviewed + loc.verified}/${loc.total} · ${trAdmin('À réviser:')} ${loc.machine + loc.needsReview} · ${trAdmin('Manquantes:')} ${loc.missing}`,
          }),
          toggleButton,
        ])
      }),
    )
  }

  if (translationChecklistRoot) {
    const localeItems = overview.items.filter((item) => item.locale === activeContentLocale)
    translationChecklistRoot.replaceChildren(
      ...localeItems.map((item) => {
        const checkbox = el('input', {
          type: 'checkbox',
          attrs: {
            'data-translation-check': 'true',
            'data-entity-type': item.entityType,
            'data-entity-id': item.entityId,
          },
        })
        if (item.translationStatus === 'machine' || item.needsReview) {
          checkbox.dataset.unreviewed = 'true'
        }
        checkbox.addEventListener('change', syncApprovalButtonState)
        const approveBtn = actionButton(
          'Approuver',
          () => {
            void mutate(
              () =>
                apiMutate('POST', '/api/translations/approve', {
                  locale: activeContentLocale,
                  items: [{ entityType: item.entityType, entityId: item.entityId }],
                  status: 'reviewed',
                  correlationId: crypto.randomUUID(),
                }),
              `Traduction approuvée (${item.entityId}).`,
            )
          },
          'button secondary small',
        )
        const statusLabel =
          item.translationStatus === 'missing'
            ? 'Manquante'
            : item.needsReview || item.translationStatus === 'machine'
              ? trAdmin('À réviser')
              : trAdmin('Révisée')
        return el('div', { className: 'translation-check-row' }, [
          checkbox,
          el('div', {}, [
            el('strong', { text: item.label }),
            el('div', {
              className: 'notice',
              text: `FR: ${item.frenchPreview} → ${activeContentLocale.toUpperCase()}: ${item.translatedPreview || '—'}`,
            }),
          ]),
          el('div', { className: 'action-bar' }, [
            el('span', {
              className: `state-chip ${item.translationStatus === 'reviewed' || item.translationStatus === 'verified' ? 'published' : 'draft'}`,
              text: statusLabel,
            }),
            approveBtn,
          ]),
        ])
      }),
    )
    syncApprovalButtonState()
  }
}

function applyContentInputDirection(): void {
  const dir = activeContentLocale === 'ar' ? 'rtl' : 'ltr'
  for (const root of [blocksRoot, flavorsRoot, galleryRoot, seoRoot]) {
    for (const input of root.querySelectorAll<HTMLElement>('input.input, textarea.input')) {
      input.setAttribute('dir', dir)
    }
  }
}

async function load(): Promise<void> {
  setStatus(trAdmin('Chargement du contenu…'))
  try {
    const [state, translations] = await Promise.all([
      apiGet<AdminContentState>(`/api/content?locale=${activeContentLocale}`),
      apiGet<TranslationOverviewPayload>('/api/translations'),
    ])
    render(state)
    applyContentInputDirection()
    renderTranslationManager(translations)
    setStatus(getActiveAdminDict().contentPage.loadedMsg, 'success')
  } catch (error) {
    reportError(error, () => void load())
  }
}

for (const button of localeButtons) {
  button.addEventListener('click', () => {
    const next = button.dataset.contentLocale as 'fr' | 'en' | 'ar' | undefined
    if (!next || next === activeContentLocale) return
    activeContentLocale = next
    for (const btn of localeButtons) {
      const isCurrent = btn.dataset.contentLocale === activeContentLocale
      btn.classList.toggle('is-active', isCurrent)
      btn.setAttribute('aria-pressed', String(isCurrent))
    }
    void load()
  })
}

selectUnreviewedButton?.addEventListener('click', () => {
  if (!translationChecklistRoot) return
  for (const checkbox of translationChecklistRoot.querySelectorAll<HTMLInputElement>('input[data-unreviewed="true"]')) {
    checkbox.checked = true
  }
  syncApprovalButtonState()
})

approveSelectedButton?.addEventListener('click', () => {
  if (!translationChecklistRoot) return
  const selected = Array.from(
    translationChecklistRoot.querySelectorAll<HTMLInputElement>('input[data-translation-check]:checked'),
  )
    .map((input) => ({
      entityType: input.dataset.entityType ?? '',
      entityId: input.dataset.entityId ?? '',
    }))
    .filter((item) => item.entityType && item.entityId)
  if (selected.length === 0) return
  void mutate(
    () =>
      apiMutate('POST', '/api/translations/approve', {
        locale: activeContentLocale,
        items: selected,
        status: 'reviewed',
        correlationId: crypto.randomUUID(),
      }),
    `${selected.length} traduction(s) approuvée(s) pour ${activeContentLocale.toUpperCase()}.`,
  )
})

reloadButton.addEventListener('click', () => void load())
void load()
