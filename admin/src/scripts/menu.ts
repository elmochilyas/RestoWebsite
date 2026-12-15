import { trAdmin } from '../lib/i18n'
import {
  AdminApiError,
  apiGet,
  apiMutate,
  formatDate,
  formatMad,
  mediaAssetPickerField,
  minorToMadInput,
  showPageError,
  type AdminCategorySummary,
  type AdminDishDetail,
  type AdminDishSummary,
  type AdminMenuPage,
} from '../lib/api-client'
import {
  actionButton,
  checkbox,
  el,
  field,
  publicationStateLabel,
  statusBanner,
  textInput,
} from '../lib/dom'

interface MenuFilters {
  q: string
  category: string
  availability: string
  status: string
  page: number
}

const filters: MenuFilters = {
  q: '',
  category: 'all',
  availability: 'all',
  status: 'all',
  page: 1,
}

let currentPage: AdminMenuPage | null = null
let selectedDishId: string | null = null
let menuRequest = 0
let editorRequest = 0
let saving = false

function required<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error(`Élément introuvable: ${selector}`)
  return node
}

const statusRoot = required<HTMLElement>('[data-menu-status]')
const categoriesRoot = required<HTMLElement>('[data-category-list]')
const dishesRoot = required<HTMLElement>('[data-dish-list]')
const editorRoot = required<HTMLElement>('[data-menu-editor]')
const publicationRoot = required<HTMLElement>('[data-menu-publication]')
const paginationRoot = required<HTMLElement>('[data-menu-pagination]')
const searchInput = required<HTMLInputElement>('[data-menu-search]')
const categoryFilter = required<HTMLSelectElement>('[data-menu-filter-category]')
const availabilityFilter = required<HTMLSelectElement>('[data-menu-filter-availability]')
const statusFilter = required<HTMLSelectElement>('[data-menu-filter-status]')
const browsePanel = required<HTMLElement>('[data-menu-browse]')
const editPanel = required<HTMLElement>('[data-menu-edit-panel]')
const categoriesPanel = required<HTMLElement>('[data-menu-categories]')
const modeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-menu-mode]'))
type MenuMode = 'browse' | 'edit' | 'create' | 'categories'
let mode: MenuMode = 'browse'

function showMode(next: MenuMode): void {
  mode = next
  browsePanel.hidden = next !== 'browse'
  editPanel.hidden = next === 'browse' || next === 'categories'
  categoriesPanel.hidden = next !== 'categories'
  for (const button of modeButtons) {
    const active = button.dataset.menuMode === (next === 'edit' ? 'browse' : next)
    button.classList.toggle('is-active', active)
    if (active) button.setAttribute('aria-current', 'step')
    else button.removeAttribute('aria-current')
  }
  if (next === 'edit' || next === 'create') editPanel.scrollIntoView({ block: 'start' })
  if (next === 'categories') categoriesPanel.scrollIntoView({ block: 'start' })
}

function setStatus(message: string, tone: 'info' | 'success' | 'error' = 'info'): void {
  statusRoot.replaceChildren(statusBanner(message, tone))
}

function reportError(error: unknown, retry?: () => void): void {
  showPageError(error, statusRoot, retry ?? (() => void loadMenu()))
}

function isConflict(error: unknown): boolean {
  return error instanceof AdminApiError && (error.status === 409 || error.code === 'CONFLICT')
}

function queryString(): string {
  const params = new URLSearchParams({
    q: filters.q,
    category: filters.category,
    availability: filters.availability,
    status: filters.status,
    page: String(filters.page),
  })
  return params.toString()
}

async function loadMenu(preferredDishId = selectedDishId): Promise<void> {
  const request = ++menuRequest
  ++editorRequest
  setStatus(trAdmin('Chargement du menu…'))
  try {
    const page = await apiGet<AdminMenuPage>(`/api/menu?${queryString()}`)
    if (request !== menuRequest) return
    if (filters.page > page.pagination.totalPages) {
      filters.page = page.pagination.totalPages
      return loadMenu(preferredDishId)
    }
    currentPage = page
    selectedDishId = preferredDishId && page.items.some((item) => item.id === preferredDishId)
      ? preferredDishId : null
    renderPage(page)
    if (selectedDishId) {
      if (!await openDish(selectedDishId, false)) return
      showMode('edit')
    } else {
      editorRoot.replaceChildren(
        el('div', { className: 'menu-editor-placeholder' }, [
          el('div', {}, [
            el('strong', { text: page.items.length ? trAdmin('Choisissez un plat dans la liste') : trAdmin('Aucun plat trouvé') }),
            el('span', { text: page.items.length ? trAdmin('Cliquez sur « Modifier » pour voir ses informations.') : trAdmin('Essayez une autre recherche ou ajoutez un plat.') }),
          ]),
        ]),
      )
      if (mode === 'edit') showMode('browse')
    }
    if (request === menuRequest) setStatus(`${trAdmin('Menu chargé')} · ${page.items.length} ${trAdmin('plat(s)')} ${trAdmin('sur cette page.')}`)
  } catch (error) {
    if (request === menuRequest) reportError(error, () => void loadMenu())
  }
}

function renderPage(page: AdminMenuPage): void {
  renderPublication(page)
  renderCategories(page.categories)
  renderDishes(page.items)
  renderPagination(page.pagination)

  const options = categoryFilter.querySelectorAll('option')
  for (const option of options) {
    if (option.value === 'all') continue
    option.remove()
  }
  for (const category of page.categories.filter((entry) => entry.status !== 'archived')) {
    categoryFilter.append(el('option', { attrs: { value: category.id }, text: category.displayName }))
  }
  categoryFilter.value = filters.category
}

function renderPublication(page: AdminMenuPage): void {
  publicationRoot.replaceChildren(
    el('div', { className: 'publication-strip' }, [
      el('strong', { text: page.publication.pendingChanges ? `${page.publication.pendingChanges} changement(s) à mettre en ligne` : trAdmin('Aucun changement à mettre en ligne') }),
      el('span', { className: 'publication-detail', text: page.publication.pendingChanges ? trAdmin('Vos visiteurs ne voient pas encore ces changements.') : trAdmin('Le site est à jour.') }),
      el('a', { className: 'inline-link', text: trAdmin('Vérifier le site'), attrs: { href: '/preview' } }),
      el('a', { className: 'inline-link', text: trAdmin('Mettre en ligne'), attrs: { href: '/publication' } }),
    ]),
  )
}

function renderCategories(categories: AdminCategorySummary[]): void {
  categoriesRoot.replaceChildren()
  const active = categories.filter((category) => category.status !== 'archived')

  if (categories.length === 0) {
    categoriesRoot.append(el('p', { className: 'muted', text: trAdmin('Aucune catégorie.') }))
    return
  }

  categories.forEach((category) => {
    const controls: HTMLElement[] = [
      actionButton('Modifier', () => openCategoryForm(category)),
    ]
    if (category.status === 'archived') {
      controls.push(
        actionButton('Restaurer', () =>
          mutate(
            () => apiMutate<{ id: string }>('POST', `/api/categories/${category.id}/restore`, {
              expectedVersion: category.version,
            }),
            trAdmin('Catégorie restaurée.'),
            () => loadMenu(),
          ),
        ),
      )
    } else {
      const activeIndex = active.findIndex((entry) => entry.id === category.id)
      controls.push(
        actionButton('↑', () => void reorderCategories(active, activeIndex, -1), 'button icon-button'),
        actionButton('↓', () => void reorderCategories(active, activeIndex, 1), 'button icon-button'),
        actionButton('Archiver', () => openCategoryArchiveForm(category, active)),
      )
    }

    categoriesRoot.append(
      el('article', { className: `list-row ${category.status === 'archived' ? 'is-archived' : ''}` }, [
        el('div', { className: 'list-row-main' }, [
          el('strong', { text: category.displayName || category.name }),
          el('span', {
            className: 'list-row-meta',
            text: `${category.dishCount} plat(s)${category.hasUnpublishedChanges ? trAdmin(' · modifications à publier') : ''}`,
          }),
        ]),
        el('div', { className: 'row-actions' }, [
          controls[0],
          el('details', { className: 'menu-row-more' }, [
            el('summary', { text: trAdmin('Autres actions') }),
            el('div', { className: 'row-actions' }, controls.slice(1)),
          ]),
        ]),
      ]),
    )
  })
}

async function reorderCategories(
  categories: AdminCategorySummary[],
  index: number,
  direction: -1 | 1,
): Promise<void> {
  const target = index + direction
  if (index < 0 || target < 0 || target >= categories.length) return
  const ids = categories.map((category) => category.id)
  ;[ids[index], ids[target]] = [ids[target]!, ids[index]!]
  await mutate(
    () => apiMutate<{ ok: true }>('PUT', '/api/categories/reorder', { ids }),
    trAdmin('Ordre des catégories mis à jour.'),
    () => loadMenu(),
  )
}

function renderDishes(items: AdminDishSummary[]): void {
  dishesRoot.replaceChildren()
  if (items.length === 0) {
    dishesRoot.append(el('p', { className: 'muted', text: trAdmin('Aucun plat ne correspond aux filtres.') }))
    return
  }

  for (const item of items) {
    const controls: HTMLElement[] = [
      actionButton('Modifier', () => void openDish(item.id)),
      actionButton(item.isAvailable ? trAdmin('Marquer indisponible') : trAdmin('Marquer disponible'), () =>
        mutate(
          async () => {
            const detail = await apiGet<AdminDishDetail>(`/api/menu/${item.id}`)
            return apiMutate<{ id: string }>('PATCH', `/api/dishes/${item.id}`, {
              ...dishInputFromDetail(detail),
              isAvailable: !item.isAvailable,
            })
          },
          trAdmin('Disponibilité mise à jour.'),
          () => loadMenu(item.id),
        ),
      ),
    ]
    if (item.status === 'archived') {
      controls.push(
        actionButton('Restaurer', () =>
          mutate(
            () => apiMutate<{ id: string }>('POST', `/api/dishes/${item.id}/restore`, {
              expectedVersion: item.version,
            }),
            trAdmin('Plat restauré.'),
            () => loadMenu(item.id),
          ),
        ),
      )
    } else {
      controls.push(
        actionButton(trAdmin('Retirer du menu'), () =>
          mutate(
            () => apiMutate<{ id: string }>('POST', `/api/dishes/${item.id}/archive`, {
              expectedVersion: item.version,
            }),
            trAdmin('Plat archivé.'),
            () => loadMenu(),
          ),
        ),
      )
    }

    const prices = item.variants.map((variant) => formatMad(variant.priceMadMinor)).join(' · ')
    dishesRoot.append(
      el('article', { className: `list-row ${selectedDishId === item.id ? 'is-selected' : ''} ${item.status === 'archived' ? 'is-archived' : ''}` }, [
        el('div', { className: 'list-row-main' }, [
          el('strong', { text: item.name }),
          el('span', {
            className: 'list-row-meta',
            text: `${item.categoryName} · ${prices || trAdmin('aucun prix')} · ${item.isAvailable ? trAdmin('disponible') : trAdmin('indisponible')}${item.hasUnpublishedChanges ? trAdmin(' · brouillon') : ''}`,
          }),
        ]),
        el('div', { className: 'row-actions' }, [
          controls[0],
          el('details', { className: 'menu-row-more' }, [
            el('summary', { text: trAdmin('Autres actions') }),
            el('div', { className: 'row-actions' }, controls.slice(1)),
          ]),
        ]),
      ]),
    )
  }
}

function renderPagination(pagination: AdminMenuPage['pagination']): void {
  const previous = actionButton(trAdmin('Précédent'), () => {
    if (filters.page > 1) { filters.page -= 1; void loadMenu() }
  })
  const next = actionButton('Suivant', () => {
    if (filters.page < pagination.totalPages) { filters.page += 1; void loadMenu() }
  })
  previous.disabled = pagination.page <= 1
  next.disabled = pagination.page >= pagination.totalPages
  paginationRoot.replaceChildren(previous, el('span', {
    className: 'pagination-label',
    text: `${trAdmin('Page')} ${pagination.page} / ${pagination.totalPages} · ${pagination.total} ${trAdmin('plat(s)')}`,
    attrs: { 'aria-live': 'polite' },
  }), next)
}

async function openDish(id: string, updateSelection = true): Promise<boolean> {
  if (updateSelection) ++menuRequest
  const request = ++editorRequest
  try {
    const detail = await apiGet<AdminDishDetail>(`/api/menu/${id}`)
    if (request !== editorRequest) return false
    if (updateSelection) {
      selectedDishId = id
      renderDishes(currentPage?.items ?? [])
    }
    renderDishEditor(detail)
    if (updateSelection) { showMode('edit'); revealEditor() }
    return true
  } catch (error) {
    if (request === editorRequest) reportError(error)
    return false
  }
}

function localized(values: Record<string, string>, locale = 'fr'): string {
  return values[locale] ?? ''
}

function dishInputFromDetail(detail: AdminDishDetail) {
  return {
    expectedVersion: detail.item.version,
    categoryId: detail.item.categoryId,
    names: { fr: localized(detail.names) },
    descriptions: { fr: localized(detail.descriptions) },
    servesLabels: { fr: localized(detail.servesLabels) },
    badges: { fr: localized(detail.badges) },
    sortOrder: detail.item.sortOrder,
    isAvailable: detail.item.isAvailable,
    portionCount: detail.item.portionCount,
    imageAssetId: detail.item.imageAssetId,
  }
}

function renderDishEditor(detail: AdminDishDetail): void {
  const item = detail.item
  editorRoot.replaceChildren()

  const categorySelect = el('select', { className: 'input' })
  for (const category of currentPage?.categories ?? []) {
    if (category.status === 'archived' && category.id !== item.categoryId) continue
    const option = el('option', { attrs: { value: category.id }, text: category.displayName })
    option.selected = category.id === item.categoryId
    categorySelect.append(option)
  }

  const name = textInput(localized(detail.names, 'fr'), { maxLength: 200 })
  const description = el('textarea', { className: 'input' })
  description.rows = 3
  description.value = localized(detail.descriptions, 'fr')
  const nameEn = textInput(localized(detail.names, 'en'), { maxLength: 200 })
  const descriptionEn = el('textarea', { className: 'input' })
  descriptionEn.rows = 2
  descriptionEn.value = localized(detail.descriptions, 'en')
  const nameAr = textInput(localized(detail.names, 'ar'), { maxLength: 200 })
  nameAr.setAttribute('dir', 'rtl')
  const descriptionAr = el('textarea', { className: 'input', attrs: { dir: 'rtl', rows: '2' } })
  descriptionAr.value = localized(detail.descriptions, 'ar')
  const servesLabel = textInput(localized(detail.servesLabels, 'fr'), { maxLength: 120 })
  const badge = textInput(localized(detail.badges, 'fr'), { maxLength: 120 })
  const sortOrder = textInput(String(item.sortOrder))
  const availability = checkbox(item.isAvailable, trAdmin('Plat disponible'))
  const portionSelect = el('select', { className: 'input' })
  for (const value of ['', '1', '2', '3', '4']) {
    const option = el('option', { attrs: { value }, text: value || trAdmin('Non précisé') })
    option.selected = String(item.portionCount ?? '') === value
    portionSelect.append(option)
  }

  const mediaSelect = el('select', { className: 'input' })
  const noImage = el('option', { attrs: { value: '' }, text: trAdmin('Aucune photo') })
  noImage.selected = !item.imageAssetId
  mediaSelect.append(noImage)
  for (const asset of detail.mediaAssets) {
    const option = el('option', { attrs: { value: asset.id }, text: `${asset.id} — ${asset.label}` })
    option.selected = asset.id === item.imageAssetId
    mediaSelect.append(option)
  }

  const form = el('form', { className: 'editor-form' }, [
    el('div', { className: 'editor-head' }, [
      el('div', {}, [
        el('h3', { text: item.name }),
        el('p', {
          className: 'muted',
          text: `${publicationStateLabel(item.status)}${item.hasUnpublishedChanges ? trAdmin(' · modifications non publiées') : ''}`,
        }),
      ]),
      el('div', { className: 'row-actions' }, [
        actionButton('Actualiser', () => void openDish(item.id, false)),
        actionButton('Fermer', closeEditor),
      ]),
    ]),
    el('div', { className: 'form-grid' }, [
      field(trAdmin('Catégorie'), categorySelect),
      field(trAdmin('Nom du plat'), name),
      field('Description', description),
      el('details', { className: 'menu-advanced-fields' }, [
        el('summary', { text: trAdmin('Traductions (EN / AR) & options avancées') }),
        el('div', { className: 'form-grid' }, [
          field(trAdmin('Nom (EN)'), nameEn),
          field(trAdmin('Description (EN)'), descriptionEn),
          field(trAdmin('Nom (AR)'), nameAr),
          field(trAdmin('Description (AR)'), descriptionAr),
          field(trAdmin('Pour combien de personnes ?'), servesLabel),
          field(trAdmin('Mention spéciale'), badge, trAdmin('Ex. : nouveau, populaire')),
          field(trAdmin('Ordre dans le menu'), sortOrder),
          field(trAdmin('Nombre de portions'), portionSelect),
        ]),
      ]),
      mediaAssetPickerField(mediaSelect, {
        label: trAdmin('Image existante'),
        hint: trAdmin('Choisissez dans la médiathèque ou sélectionnez un média enregistré.'),
        pickerTitle: trAdmin('Choisir une image pour ce plat'),
        dataAttr: 'dish-image',
      }),
      el('div', { className: 'field field-checkbox' }, [availability]),
    ]),
    el('div', { className: 'form-actions' }, [
      actionButton(trAdmin('Enregistrer les informations'), () =>
        mutate(
          () =>
            apiMutate<{ id: string }>('PATCH', `/api/dishes/${item.id}`, {
              expectedVersion: item.version,
              categoryId: categorySelect.value,
              names: {
                fr: name.value,
                ...(nameEn.value.trim() ? { en: nameEn.value } : {}),
                ...(nameAr.value.trim() ? { ar: nameAr.value } : {}),
              },
              descriptions: {
                fr: description.value,
                ...(descriptionEn.value.trim() ? { en: descriptionEn.value } : {}),
                ...(descriptionAr.value.trim() ? { ar: descriptionAr.value } : {}),
              },
              servesLabels: { ...detail.servesLabels, fr: servesLabel.value },
              badges: { ...detail.badges, fr: badge.value },
              sortOrder: Number(sortOrder.value),
              isAvailable: availability.querySelector('input')?.checked ?? false,
              portionCount: portionSelect.value ? Number(portionSelect.value) : null,
              imageAssetId: mediaSelect.value || null,
            }),
          trAdmin('Plat enregistré en brouillon.'),
          () => loadMenu(item.id),
        ),
        'button primary',
      ),
    ]),
  ])
  form.addEventListener('submit', (event) => event.preventDefault())
  editorRoot.append(form)

  renderVariantEditor(detail)
  renderRevisions(detail)
}

function renderVariantEditor(detail: AdminDishDetail): void {
  const section = el('section', { className: 'card nested-card' }, [
    el('div', { className: 'card-head' }, [
      el('h3', { text: trAdmin('Prix du plat') }),
      el('span', { text: trAdmin('Montants en dirhams marocains') }),
    ]),
  ])

  for (const variant of detail.variants) {
    const variantName = textInput(localized(detail.variantNames[variant.id] ?? {}), { maxLength: 120 })
    const price = textInput(minorToMadInput(variant.priceMadMinor))
    price.inputMode = 'decimal'
    const order = textInput(String(variant.sortOrder))
    const available = checkbox(variant.isAvailable, trAdmin('Prix disponible'))

    section.append(
      el('form', { className: 'variant-row' }, [
        field(trAdmin('Libellé'), variantName),
        field(trAdmin('Prix DH'), price, trAdmin('Exemple : 230 ou 230,50. Aucun arrondi.')),
        field('Ordre', order),
        el('div', { className: 'field field-checkbox' }, [available]),
        el('div', { className: 'row-actions' }, [
          actionButton('Enregistrer', () =>
            mutate(
              () =>
                apiMutate<{ id: string }>('PATCH', `/api/variants/${variant.id}`, {
                  expectedVersion: variant.version,
                  names: { fr: variantName.value },
                  priceMad: price.value,
                  isAvailable: available.querySelector('input')?.checked ?? false,
                  sortOrder: Number(order.value),
                }),
              trAdmin('Prix enregistré en brouillon.'),
              () => loadMenu(detail.item.id),
            ),
            'button primary small',
          ),
          actionButton('Retirer', () =>
            mutate(
              () =>
                apiMutate<{ id: string }>('POST', `/api/variants/${variant.id}/archive`, {
                  expectedVersion: variant.version,
                }),
              trAdmin('Variante archivée.'),
              () => loadMenu(detail.item.id),
            ),
            'button danger small',
          ),
        ]),
      ]),
    )
  }

  const newName = textInput(trAdmin('À la carte'), { maxLength: 120 })
  const newPrice = textInput('0.00')
  newPrice.inputMode = 'decimal'
  const newAvailable = checkbox(true, trAdmin('Prix disponible'))
  section.append(
    el('form', { className: 'variant-row variant-create' }, [
      field(trAdmin('Nouveau libellé'), newName),
      field(trAdmin('Nouveau prix DH'), newPrice),
      el('div', { className: 'field field-checkbox' }, [newAvailable]),
      el('div', { className: 'row-actions' }, [
        actionButton(trAdmin('Ajouter un prix'), () =>
          mutate(
            () =>
              apiMutate<{ id: string }>('POST', '/api/variants', {
                itemId: detail.item.id,
                names: { fr: newName.value },
                priceMad: newPrice.value,
                isAvailable: newAvailable.querySelector('input')?.checked ?? false,
                sortOrder: detail.variants.length,
              }),
            trAdmin('Prix ajouté en brouillon.'),
            () => loadMenu(detail.item.id),
          ),
          'button secondary small',
        ),
      ]),
    ]),
  )
  editorRoot.append(section)
  section.querySelectorAll('form').forEach((form) => {
    form.addEventListener('submit', (event) => event.preventDefault())
  })
}

function renderRevisions(detail: AdminDishDetail): void {
  const section = el('section', { className: 'card nested-card' }, [
    el('div', { className: 'card-head' }, [
      el('h3', { text: trAdmin('Historique du plat') }),
      el('span', { text: trAdmin('10 dernières révisions') }),
    ]),
  ])
  if (detail.revisions.length === 0) {
    section.append(el('p', { className: 'muted', text: trAdmin('Aucune révision enregistrée.') }))
  } else {
    const list = el('ul', { className: 'activity-list' })
    for (const revision of detail.revisions) {
      list.append(
        el('li', {}, [
          el('span', { className: 'activity-action', text: revision.action }),
          el('span', {
            className: 'activity-meta',
            text: `${revision.actorEmail} · ${formatDate(revision.createdAt)}`,
          }),
        ]),
      )
    }
    section.append(list)
  }
  const history = el('details', { className: 'menu-history' }, [el('summary', { text: trAdmin('Voir les anciennes modifications') }), section])
  editorRoot.append(history)
}

function openCategoryForm(category?: AdminCategorySummary): void {
  showMode('categories')
  const title = document.querySelector<HTMLElement>('#editor-title')
  if (title) title.textContent = category ? trAdmin('Modifier la catégorie') : trAdmin('Ajouter une catégorie')
  ++menuRequest
  ++editorRequest
  const isEdit = Boolean(category)
  const locales = [
    { code: 'fr', label: trAdmin('Français') },
    { code: 'en', label: trAdmin('English') },
    { code: 'ar', label: trAdmin('العربية') },
  ] as const
  const localizedFields = locales.map(({ code, label }) => {
    const name = textInput(category?.names?.[code] ?? (code === 'fr' ? category?.name ?? '' : ''), { maxLength: 200 })
    const displayName = textInput(category?.displayNames?.[code] ?? (code === 'fr' ? category?.displayName ?? '' : ''), { maxLength: 200 })
    const description = el('textarea', { className: 'input' })
    description.rows = 3
    description.value = category?.descriptions?.[code] ?? (code === 'fr' ? category?.description ?? '' : '')
    return {
      code,
      name,
      displayName,
      description,
      section: el('fieldset', { className: 'form-section' }, [
        el('legend', { text: label }),
        field(trAdmin('Nom de la catégorie'), name),
        field(trAdmin('Nom affiché'), displayName),
        field('Description', description),
      ]),
    }
  })
  const sortOrder = textInput(String(category?.sortOrder ?? 0))
  const id = textInput(category?.id ?? '', { maxLength: 64 })

  const form = el('form', { className: 'editor-form' }, [
    el('div', { className: 'editor-head' }, [
      el('h3', { text: category ? trAdmin('Modifier la catégorie') : trAdmin('Nouvelle catégorie') }),
      actionButton('Fermer', closeCategoryEditor),
    ]),
    el('div', { className: 'form-grid' }, [
      !isEdit ? field(trAdmin('Identifiant (facultatif)'), id, trAdmin('Lettres minuscules, chiffres et tirets.')) : null,
      ...localizedFields.map((localized) => localized.section),
      field(trAdmin('Ordre d’affichage'), sortOrder),
    ]),
    el('div', { className: 'form-actions' }, [
      actionButton(
        category ? trAdmin('Enregistrer la catégorie') : trAdmin('Créer la catégorie'),
        () => {
          const body = {
            ...(category ? { expectedVersion: category.version } : id.value ? { id: id.value } : {}),
            names: Object.fromEntries(localizedFields.map(({ code, name }) => [code, name.value])),
            displayNames: Object.fromEntries(localizedFields.map(({ code, displayName }) => [code, displayName.value])),
            descriptions: Object.fromEntries(localizedFields.map(({ code, description }) => [code, description.value])),
            sortOrder: Number(sortOrder.value),
          }
          mutate(
            () =>
              category
                ? apiMutate<{ id: string }>('PATCH', `/api/categories/${category.id}`, body)
                : apiMutate<{ id: string }>('POST', '/api/categories', body),
            category ? trAdmin('Catégorie enregistrée en brouillon.') : trAdmin('Catégorie créée en brouillon.'),
            () => { closeCategoryEditor(); return loadMenu() },
          )
        },
        'button primary',
      ),
    ]),
  ])
  form.addEventListener('submit', (event) => event.preventDefault())
  editorRoot.replaceChildren(form)
  editPanel.hidden = false
  revealEditor()
}

function openCategoryArchiveForm(category: AdminCategorySummary, active: AdminCategorySummary[]): void {
  showMode('categories')
  const title = document.querySelector<HTMLElement>('#editor-title')
  if (title) title.textContent = trAdmin('Archiver une catégorie')
  ++menuRequest
  ++editorRequest
  const destination = el('select', { className: 'input' })
  destination.append(el('option', { attrs: { value: '' }, text: trAdmin('Aucune') }))
  for (const candidate of active.filter((entry) => entry.id !== category.id)) {
    destination.append(el('option', { attrs: { value: candidate.id }, text: candidate.displayName }))
  }
  const note = category.dishCount > 0
    ? trAdmin('Cette catégorie contient des plats : choisissez une catégorie de destination.')
    : trAdmin('Aucun plat ne sera déplacé.')

  const form = el('form', { className: 'editor-form' }, [
    el('div', { className: 'editor-head' }, [
      el('h3', { text: `Archiver ${category.displayName}` }),
      actionButton('Annuler', closeCategoryEditor),
    ]),
    field(trAdmin('Déplacer les plats vers'), destination, note),
    el('div', { className: 'form-actions' }, [
      actionButton(
        trAdmin('Archiver la catégorie'),
        () =>
          mutate(
            () =>
              apiMutate<{ id: string }>('POST', `/api/categories/${category.id}/archive`, {
                expectedVersion: category.version,
                reassignCategoryId: destination.value || null,
              }),
            trAdmin('Catégorie archivée.'),
            () => { closeCategoryEditor(); return loadMenu() },
          ),
        'button danger',
      ),
    ]),
  ])
  form.addEventListener('submit', (event) => event.preventDefault())
  editorRoot.replaceChildren(form)
  editPanel.hidden = false
  revealEditor()
}

function openDishCreateForm(): void {
  showMode('create')
  const title = document.querySelector<HTMLElement>('#editor-title')
  if (title) title.textContent = trAdmin('Ajouter un plat')
  ++menuRequest
  ++editorRequest
  const categorySelect = el('select', { className: 'input' })
  for (const category of currentPage?.categories ?? []) {
    if (category.status === 'archived') continue
    categorySelect.append(el('option', { attrs: { value: category.id }, text: category.displayName }))
  }
  const id = textInput('', { maxLength: 64 })
  const name = textInput('', { maxLength: 200 })
  const description = el('textarea', { className: 'input' })
  description.rows = 3
  const servesLabel = textInput('', { maxLength: 120 })
  const badge = textInput('', { maxLength: 120 })
  const sortOrder = textInput('0')
  const availability = checkbox(true, trAdmin('Plat disponible'))
  const variantName = textInput(trAdmin('À la carte'), { maxLength: 120 })
  const variantPrice = textInput('0.00')
  variantPrice.inputMode = 'decimal'

  const form = el('form', { className: 'editor-form' }, [
    el('div', { className: 'editor-head' }, [
      el('h3', { text: trAdmin('Nouveau plat') }),
      actionButton('Fermer', closeEditor),
    ]),
    el('div', { className: 'form-grid' }, [
      field(trAdmin('Catégorie'), categorySelect),
      field(trAdmin('Nom du plat'), name),
      field('Description', description),
      field(trAdmin('Prix en DH'), variantPrice),
      el('div', { className: 'field field-checkbox' }, [availability]),
      el('details', { className: 'menu-advanced-fields' }, [
        el('summary', { text: trAdmin('Plus d’options pour ce plat') }),
        el('div', { className: 'form-grid' }, [
          field(trAdmin('Identifiant (facultatif)'), id, trAdmin('Stable et non modifiable après création.')),
          field(trAdmin('Pour combien de personnes ?'), servesLabel),
          field(trAdmin('Mention spéciale'), badge),
          field(trAdmin('Ordre dans le menu'), sortOrder),
          field(trAdmin('Nom de ce prix'), variantName, trAdmin('Ex. : à la carte, menu, grand format')),
        ]),
      ]),
    ]),
    el('div', { className: 'form-actions' }, [
      actionButton(
        trAdmin('Créer le plat'),
        () =>
          mutate(
            async () => {
              const created = await apiMutate<{ id: string }>('POST', '/api/dishes', {
                ...(id.value ? { id: id.value } : {}),
                categoryId: categorySelect.value,
                names: { fr: name.value },
                descriptions: { fr: description.value },
                servesLabels: { fr: servesLabel.value },
                badges: { fr: badge.value },
                sortOrder: Number(sortOrder.value),
                isAvailable: availability.querySelector('input')?.checked ?? false,
                portionCount: null,
                imageAssetId: null,
                variants: [
                  {
                    names: { fr: variantName.value },
                    priceMad: variantPrice.value,
                    isAvailable: true,
                    sortOrder: 0,
                  },
                ],
              })
              return created
            },
            trAdmin('Plat créé en brouillon.'),
            (result) => loadMenu((result as { id?: string } | undefined)?.id),
          ),
        'button primary',
      ),
    ]),
  ])
  form.addEventListener('submit', (event) => event.preventDefault())
  editorRoot.replaceChildren(form)
  revealEditor()
}

function revealEditor(): void {
  if (window.matchMedia('(max-width: 1279px)').matches) {
    editorRoot.closest<HTMLElement>('.editor-card')?.scrollIntoView({ block: 'start' })
  }
  editorRoot.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true })
}

async function mutate(
  action: () => Promise<unknown>,
  successMessage: string,
  after: (result: unknown) => Promise<void> | void = () => loadMenu(),
): Promise<void> {
  if (saving) return
  saving = true
  setStatus(trAdmin('Enregistrement en cours…'))
  try {
    const result = await action()
    setStatus(successMessage, 'success')
    await after(result)
  } catch (error) {
    reportError(error, isConflict(error) ? () => void loadMenu() : undefined)
  } finally {
    saving = false
  }
}

function closeEditor(): void {
  ++menuRequest
  ++editorRequest
  editorRoot.replaceChildren()
  selectedDishId = null
  showMode('browse')
}

function closeCategoryEditor(): void {
  ++menuRequest
  ++editorRequest
  editorRoot.replaceChildren()
  showMode('categories')
}

modeButtons.forEach((button) => button.addEventListener('click', () => {
  const next = button.dataset.menuMode as MenuMode
  if (next === 'create') openDishCreateForm()
  else {
    selectedDishId = null
    ++editorRequest
    showMode(next === 'categories' ? 'categories' : 'browse')
  }
}))

searchInput.addEventListener('input', () => {
  filters.q = searchInput.value.trim()
  filters.page = 1
  void loadMenu()
})
categoryFilter.addEventListener('change', () => {
  filters.category = categoryFilter.value
  filters.page = 1
  void loadMenu()
})
availabilityFilter.addEventListener('change', () => {
  filters.availability = availabilityFilter.value
  filters.page = 1
  void loadMenu()
})
statusFilter.addEventListener('change', () => {
  filters.status = statusFilter.value
  filters.page = 1
  void loadMenu()
})
required<HTMLButtonElement>('[data-menu-reload]').addEventListener('click', () => void loadMenu())
required<HTMLButtonElement>('[data-category-create]').addEventListener('click', () => openCategoryForm())

void loadMenu()
