import { el } from '../../admin/src/lib/dom'
import { getActiveAdminDict } from '../../admin/src/lib/i18n'
import { isVideoFile, mediaFileMimeType } from '../../admin/src/lib/media-processing'
import { dishUpdateSchema } from '../../src/lib/contracts/menu-admin'

declare global {
  interface Window { __adminTestResult?: { passed: string[]; error?: string } }
}
const passed: string[] = []
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
  passed.push(message)
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
async function settle() { for (let i = 0; i < 10; i++) await tick() }
const response = (data: unknown) => new Response(JSON.stringify({ data }), { headers: { 'content-type': 'application/json' } })
const node = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
function click(label: string, root: ParentNode = document) {
  const button = Array.from(root.querySelectorAll('button')).find((entry) => entry.textContent === label)
  if (!button) throw new Error(`Missing button: ${label}`)
  button.click()
}
function fixture(attributes: string[], controls: Record<string, string> = {}) {
  document.body.replaceChildren(...attributes.map((attribute) => el((controls[attribute] ?? 'div') as 'div', { attrs: { [`data-${attribute}`]: '' } })))
}

async function run() {
  const select = el('select', {}, [el('option', { text: 'Aucune image', attrs: { value: '' } })])
  assert(select.value === '', 'Empty select values stay empty instead of becoming the label')
  assert(el('img', { attrs: { alt: '', 'data-test': '' } }).hasAttribute('alt'), 'Empty accessibility and data attributes are retained')

  fixture(['menu-status', 'category-list', 'dish-list', 'menu-editor', 'menu-publication', 'menu-pagination', 'menu-search', 'menu-filter-category', 'menu-filter-availability', 'menu-filter-status', 'menu-reload', 'category-create', 'dish-create', 'menu-browse', 'menu-edit-panel', 'menu-categories', 'menu-mode'], {
    'menu-search': 'input', 'menu-filter-category': 'select', 'menu-filter-availability': 'select', 'menu-filter-status': 'select', 'menu-reload': 'button', 'category-create': 'button', 'dish-create': 'button',
  })
  node('[data-menu-edit-panel]').hidden = true
  node('[data-menu-categories]').hidden = true
  const item = { id: 'dish-a', categoryId: 'category-a', categoryName: 'Category', name: 'Dish A', description: 'Description du plat', badge: '', servesLabel: '', sortOrder: 0, status: 'draft', isAvailable: true, portionCount: null, imageAssetId: null, version: 7, updatedAt: '', variants: [], hasUnpublishedChanges: true }
  const detail = (id = item.id) => ({ item: { ...item, id, name: id }, names: { fr: id }, descriptions: { fr: item.description }, servesLabels: { fr: '' }, badges: { fr: '' }, variants: [], variantNames: {}, mediaAssets: [], revisions: [] })
  const menu = { items: [item, { ...item, id: 'dish-b', name: 'Dish B' }], categories: [{ id: 'category-a', name: 'Category', displayName: 'Category', description: '', status: 'draft', version: 1, sortOrder: 0, dishCount: 2 }], pagination: { page: 1, totalPages: 1, total: 2, perPage: 25 }, publication: { version: 2, status: 'published', publishedAt: '', pendingChanges: 1 } }
  let mutation: unknown
  let failMutation = false
  let pendingDetail: ((value: Response) => void) | undefined
  window.fetch = (async (input, init) => {
    const url = String(input)
    if (init?.method === 'PATCH') {
      mutation = JSON.parse(String(init.body))
      if (failMutation) return new Response(JSON.stringify({ error: { message: 'Save failed' } }), { status: 422 })
      return response({ id: item.id })
    }
    if (url.startsWith('/api/menu?')) return response(menu)
    if (url === '/api/menu/dish-b') return new Promise<Response>((resolve) => { pendingDetail = resolve })
    return response(detail())
  }) as typeof fetch
  await import('../../admin/src/scripts/menu')
  await settle()
  assert(node('[data-menu-edit-panel]').hidden, 'Editor stays hidden until a dish is selected')
  click('Modifier', node('[data-dish-list]'))
  await settle()
  assert(!node('[data-menu-edit-panel]').hidden && node('[data-menu-browse]').hidden, 'Selecting a dish opens a focused editor view')
  click('Marquer indisponible', node('[data-dish-list]'))
  await settle()
  assert(dishUpdateSchema.safeParse(mutation).success, 'Availability toggle sends a valid versioned API payload')
  assert((mutation as { isAvailable: boolean }).isAvailable === false, 'Availability toggle changes the intended value')
  click('Enregistrer les informations')
  await settle()
  assert((mutation as { imageAssetId: unknown; portionCount: unknown }).imageAssetId === null && (mutation as { portionCount: unknown }).portionCount === null, 'Saving an imageless dish preserves null image and portion values')
  failMutation = true
  click('Enregistrer les informations')
  await settle()
  assert(node('[data-menu-status]').textContent?.includes('Save failed'), 'Failed saves display the server error')
  node<HTMLButtonElement>('[data-menu-status] button').click()
  await settle()
  assert(!node('[data-menu-status]').textContent?.includes('Plat enregistré'), 'Error recovery never claims a failed save succeeded')
  const editors = node('[data-dish-list]').querySelectorAll<HTMLButtonElement>('button')
  Array.from(editors).filter((button) => button.textContent === 'Modifier')[1]!.click()
  await tick()
  node<HTMLButtonElement>('[data-menu-mode]').dataset.menuMode = 'create'
  node<HTMLButtonElement>('[data-menu-mode]').click()
  pendingDetail!(response(detail('dish-b')))
  await settle()
  assert(node('[data-menu-editor] h3').textContent === 'Nouveau plat', 'Late dish responses cannot replace a new-dish form')
  node<HTMLButtonElement>('[data-menu-mode]').dataset.menuMode = 'categories'
  node<HTMLButtonElement>('[data-menu-mode]').click()
  node<HTMLButtonElement>('[data-category-create]').click()
  assert(!node('[data-menu-edit-panel]').hidden && !node('[data-menu-categories]').hidden, 'Category form opens visibly beside category management')
  click('Fermer', node('[data-menu-editor]'))
  assert(node('[data-menu-edit-panel]').hidden && !node('[data-menu-categories]').hidden, 'Closing a category form returns to category management')

  fixture(['featured-status', 'featured-list', 'featured-counter', 'featured-save', 'featured-reload'], { 'featured-save': 'button', 'featured-reload': 'button' })
  let savedIds: string[] = []
  const candidates = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id, categoryName: 'Category', priceMadMinor: 100, isAvailable: id !== 'a', eligible: id !== 'a', reason: null, imageAssetId: null }))
  window.fetch = (async (_input, init) => {
    if (init?.method === 'POST') { savedIds = JSON.parse(String(init.body)).itemIds; return response({ selectedIds: savedIds, candidates }) }
    return response({ selectedIds: savedIds.length ? savedIds : ['d', 'c', 'b', 'a'], candidates })
  }) as typeof fetch
  await import('../../admin/src/scripts/featured')
  await settle()
  assert(!node<HTMLInputElement>('input[value="a"]').checked, 'Ineligible featured dishes no longer trap the selection')
  node<HTMLInputElement>('input[value="e"]').click()
  node<HTMLButtonElement>('[data-featured-save]').click()
  node<HTMLButtonElement>('[data-featured-save]').click()
  await settle()
  assert(savedIds.join(',') === 'd,c,b,e', 'Featured saves preserve existing display order when replacing a dish')
  assert(node('[data-featured-status]').textContent?.includes(getActiveAdminDict().featuredPage.successMsg), 'Featured success feedback survives its refresh')

  fixture(['publication-status', 'publication-current', 'publication-check', 'publication-history', 'publication-notes', 'publication-publish', 'publication-rollback-version', 'publication-rollback', 'publication-reload', 'publication-confirm', 'publication-confirm-details', 'publication-confirm-warnings', 'publication-confirm-publish', 'publication-confirm-cancel'], { 'publication-notes': 'input', 'publication-publish': 'button', 'publication-rollback-version': 'select', 'publication-rollback': 'button', 'publication-reload': 'button', 'publication-confirm': 'dialog', 'publication-confirm-publish': 'button', 'publication-confirm-cancel': 'button' })
  let rollbackCount = 0
  window.confirm = () => true
  window.fetch = (async (input, init) => {
    const url = String(input)
    if (init?.method === 'POST') { rollbackCount++; return response({ version: 1, rolledBackFrom: 2 }) }
    if (url === '/api/menu') return response(menu)
    if (url.endsWith('/check')) return response({ ok: true, issues: [], pending: { total: 3, categories: 0, dishes: 0, variants: 0, featured: 0, content: 1, restaurant: 1, media: 1 } })
    if (url.endsWith('/history')) return response([1, 2].map((version) => ({ version, state: 'published', publishedAt: '', publishedBy: '' })))
    return response({ draftOfVersion: 3 })
  }) as typeof fetch
  await import('../../admin/src/scripts/publication')
  await settle()
  const rollbackSelect = node<HTMLSelectElement>('[data-publication-rollback-version]')
  const rollbackButton = node<HTMLButtonElement>('[data-publication-rollback]')
  assert(rollbackSelect.value === '' && rollbackButton.disabled, 'Rollback requires an explicitly selected version')
  rollbackSelect.value = '1'
  rollbackSelect.dispatchEvent(new Event('change'))
  assert(!rollbackButton.disabled, 'Choosing an earlier version enables rollback')
  rollbackButton.click()
  await settle()
  rollbackSelect.value = '1'
  rollbackSelect.dispatchEvent(new Event('change'))
  assert(rollbackCount === 1 && !rollbackButton.disabled, 'Rollback controls recover after the request and refresh')
  assert(node('[data-publication-current]').textContent?.includes('1 média(s)'), 'Publication summary includes content, restaurant and media changes')

  document.body.replaceChildren()
  const { openMediaPicker } = await import('../../admin/src/scripts/media-picker')
  const requests: Array<{ url: string; resolve: (value: Response) => void }> = []
  window.fetch = ((input) => new Promise<Response>((resolve) => requests.push({ url: String(input), resolve }))) as typeof fetch
  const picker = openMediaPicker()
  node<HTMLInputElement>('input[type="search"]').value = 'new'
  node('input[type="search"]').dispatchEvent(new Event('input'))
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert(requests.length === 2, 'Media search starts the latest query while an old request is pending')
  requests[1]!.resolve(response({ items: [], nextCursor: null }))
  await settle()
  requests[0]!.resolve(response({ items: [{ id: 'stale', status: 'staging', kind: 'image' }], nextCursor: null }))
  await settle()
  assert(!document.querySelector('[data-media-picker-select="stale"]'), 'Out-of-order media responses cannot replace current results')
  click('Fermer')
  assert(await picker === null, 'Closing the media picker settles its promise')

  const mediaControls = {
    search: 'input', kind: 'select', 'status-filter': 'select', provenance: 'select', sort: 'select', reload: 'button', 'picker-demo': 'button', 'load-more': 'button', file: 'input', purpose: 'select', title: 'input', alt: 'input', decorative: 'input', caption: 'textarea', origin: 'select', owner: 'input', 'upload-submit': 'button', 'upload-cancel': 'button', 'replace-file': 'input',
  }
  fixture(['status', 'capability-notice', 'usage', 'search', 'kind', 'status-filter', 'provenance', 'sort', 'reload', 'picker-demo', 'picker-result', 'grid', 'count', 'load-more', 'sentinel', 'detail', 'file', 'purpose', 'title', 'alt', 'decorative', 'caption', 'origin', 'owner', 'crop', 'video-preview', 'size-report', 'progress', 'upload-submit', 'upload-cancel', 'replace-file'].map((name) => `media-${name}`), Object.fromEntries(Object.entries(mediaControls).map(([name, tag]) => [`media-${name}`, tag])))
  window.fetch = (async (input) => {
    if (String(input) === '/api/me') return response({ capabilities: { mediaUploads: 'available' } })
    if (String(input) === '/api/media-usage') return response({ totalAssets: 0, stagingAssets: 0, publishedAssets: 0, archivedAssets: 0, trackedBytes: 0, unusedAssets: 0 })
    return new Response(JSON.stringify({ error: { message: 'Library unavailable' } }), { status: 503 })
  }) as typeof fetch
  await import('../../admin/src/scripts/media')
  await settle()
  assert(node('[data-media-status]').textContent?.includes('Library unavailable'), 'Media initialization preserves loading failures instead of showing success')
  requests.length = 0
  window.fetch = ((input) => new Promise<Response>((resolve) => requests.push({ url: String(input), resolve }))) as typeof fetch
  node<HTMLButtonElement>('[data-media-reload]').click()
  const kind = node<HTMLSelectElement>('[data-media-kind]')
  kind.append(el('option', { attrs: { value: 'video' }, text: 'Video' }))
  kind.value = 'video'
  kind.dispatchEvent(new Event('change'))
  assert(requests.length === 2 && requests[1]!.url.includes('kind=video'), 'Media filters are not discarded while a library load is pending')
  requests[1]!.resolve(response({ items: [], nextCursor: null, total: 0 }))
  await settle()
  requests[0]!.resolve(response({ items: [], nextCursor: null, total: 99 }))
  await settle()
  assert(!node('[data-media-count]').textContent?.includes('99'), 'Late media library responses cannot overwrite current filter results')

  const purpose = node<HTMLSelectElement>('[data-media-purpose]')
  purpose.append(el('option', { attrs: { value: 'general' }, text: 'General' }), el('option', { attrs: { value: 'hero' }, text: 'Hero' }))
  purpose.value = 'general'
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 640
  canvas.getContext('2d')!.fillRect(0, 0, 640, 640)
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!), 'image/png'))
  const files = new DataTransfer()
  files.items.add(new File([blob], 'test.png', { type: 'image/png' }))
  const fileInput = node<HTMLInputElement>('[data-media-file]')
  fileInput.type = 'file'
  fileInput.files = files.files
  fileInput.dispatchEvent(new Event('change'))
  assert(fileInput.files?.[0]?.name === 'test.png', 'Selecting a source file keeps the native file selection visible while it is prepared')
  const upload = node<HTMLButtonElement>('[data-media-upload-submit]')
  for (let i = 0; i < 200 && upload.disabled; i++) await new Promise((resolve) => setTimeout(resolve, 10))
  if (upload.disabled) throw new Error(`Image preparation failed: ${node('[data-media-status]').textContent} ${node('[data-media-progress]').textContent}`)
  assert(!upload.disabled, 'Image preparation produces an uploadable image in the real browser')
  purpose.value = 'hero'
  purpose.dispatchEvent(new Event('change'))
  assert(upload.disabled, 'Changing crop purpose immediately prevents uploading stale prepared bytes')

  const extensionOnlyVideo = new File(['video'], 'moment-02.mp4', { type: '' })
  assert(mediaFileMimeType(extensionOnlyVideo) === 'video/mp4' && isVideoFile(extensionOnlyVideo), 'MP4 uploads are recognized when the browser leaves the MIME type blank')
}

run().then(() => { window.__adminTestResult = { passed } }).catch((error) => { window.__adminTestResult = { passed, error: String(error.stack ?? error) } })
