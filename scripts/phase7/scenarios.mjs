import { artifactPath } from '../artifact-path.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

const PUBLIC_BASE = process.env.P7_PUBLIC_BASE ?? 'http://127.0.0.1:4324'
const ADMIN_BASE = process.env.P7_ADMIN_BASE ?? 'http://127.0.0.1:4325'
const PUBLIC_PORT = Number(new URL(PUBLIC_BASE).port || 4324)
const ADMIN_PORT = Number(new URL(ADMIN_BASE).port || 4325)
const ADMIN_EMAIL = process.env.P7_ADMIN_EMAIL ?? 'owner@example.test'
const D1_ID = 'local-phase1-admin'
const OUT = process.env.P7_OUT ?? artifactPath('phase7')
const FIXTURES = path.join(OUT, 'fixtures')

fs.mkdirSync(FIXTURES, { recursive: true })

const steps = []
const failures = []

function record(name, ok, detail = {}) {
  const step = { name, ok, at: new Date().toISOString(), ...detail }
  steps.push(step)
  if (!ok) failures.push(step)
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`)
  return step
}

function expect(condition, message) {
  if (!condition) throw new Error(message)
}

function htmlHasPrice(html, priceMad) {
  const escaped = String(priceMad).replaceAll('.', '\\.')
  return new RegExp(`(?:^|[^\\d])${escaped}(?:\\.0+)?\\s*(?:<[^>]+>\\s*)?DH`).test(html)
}

async function adminApi(route, { method = 'GET', body, headers = {} } = {}) {
  const requestHeaders = {
    'x-dev-admin-email': ADMIN_EMAIL,
    origin: ADMIN_BASE,
    ...headers,
  }
  let payload
  if (body !== undefined) {
    requestHeaders['content-type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  const response = await fetch(`${ADMIN_BASE}${route}`, { method, headers: requestHeaders, body: payload })
  const text = await response.text()
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    parsed = text
  }
  return { status: response.status, body: parsed, text, headers: response.headers }
}

function sqlLiteral(value) {
  if (value === null || value === undefined) return 'NULL'
  if (typeof value === 'number') return String(value)
  return `'${String(value).replaceAll("'", "''")}'`
}

function upsertSql(table, row) {
  const columns = Object.keys(row)
  return `INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => sqlLiteral(row[column])).join(', ')})`
}

async function localApi(port, route, init) {
  const response = await fetch(`http://127.0.0.1:${port}/cdn-cgi/local/explorer/api${route}`, init)
  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.includes('json')) {
    const body = await response.json()
    if (!response.ok || body.success === false) {
      const message = body.errors?.map((error) => error.message).join('; ') ?? `HTTP ${response.status}`
      throw new Error(`local explorer ${route}: ${message}`)
    }
    return body
  }
  if (!response.ok) throw new Error(`local explorer ${route}: HTTP ${response.status}`)
  return response
}

async function d1Query(port, sql) {
  try {
    const body = await localApi(port, `/d1/database/${D1_ID}/raw`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sql }),
    })
    const result = body.result?.[0]?.results
    const columns = result?.columns ?? []
    return (result?.rows ?? []).map((row) =>
      Object.fromEntries(columns.map((column, index) => [column, row[index]])),
    )
  } catch (error) {
    throw new Error(`${String(error)} | SQL: ${sql.slice(0, 800)}`)
  }
}

async function r2Get(port, bucket, key) {
  const route = `/r2/buckets/${encodeURIComponent(bucket)}/objects/${encodeURIComponent(key)}`
  const response = await fetch(`http://127.0.0.1:${port}/cdn-cgi/local/explorer/api${route}`)
  if (!response.ok) {
    throw new Error(`local explorer ${route}: HTTP ${response.status} ${(await response.text()).slice(0, 300)}`)
  }
  return Buffer.from(await response.arrayBuffer())
}

async function r2Put(port, bucket, key, bytes, contentType = 'application/octet-stream') {
  await localApi(port, `/r2/buckets/${encodeURIComponent(bucket)}/objects/${encodeURIComponent(key)}`, {
    method: 'PUT',
    headers: { 'content-type': contentType },
    body: bytes,
  })
}

async function kvPut(port, namespace, key, value) {
  await localApi(port, `/storage/kv/namespaces/${namespace}/values/${encodeURIComponent(key)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/octet-stream' },
    body: value,
  })
}

async function mirrorPublication() {
  const stateRows = await d1Query(ADMIN_PORT, `SELECT * FROM publication_state WHERE id = 'current'`)
  const state = stateRows[0]
  expect(state, 'admin publication_state/current is missing')
  const versions = await d1Query(ADMIN_PORT, 'SELECT * FROM publication_versions ORDER BY version')
  for (const version of versions) {
    await d1Query(PUBLIC_PORT, upsertSql('publication_versions', version))
    if (version.snapshot_key && version.snapshot_key.startsWith('site-v')) {
      const bytes = await r2Get(ADMIN_PORT, 'local-content-snapshots', version.snapshot_key)
      await r2Put(PUBLIC_PORT, 'local-content-snapshots', version.snapshot_key, bytes, 'application/json; charset=utf-8')
    }
  }
  await d1Query(PUBLIC_PORT, upsertSql('publication_state', state))
  await kvPut(
    PUBLIC_PORT,
    'local-publication-state',
    'current',
    JSON.stringify({
      version: state.version,
      snapshotKey: state.snapshot_key,
      checksumSha256: state.checksum_sha256,
      publishedAt: state.published_at,
    }),
  )
  return state
}

async function mirrorMediaAsset(assetId) {
  const assets = await d1Query(ADMIN_PORT, `SELECT * FROM media_assets WHERE id = ${sqlLiteral(assetId)}`)
  expect(assets[0], `admin media asset ${assetId} is missing`)
  const files = await d1Query(ADMIN_PORT, `SELECT * FROM media_asset_files WHERE asset_id = ${sqlLiteral(assetId)}`)
  await d1Query(PUBLIC_PORT, upsertSql('media_assets', assets[0]))
  for (const file of files) {
    await d1Query(PUBLIC_PORT, upsertSql('media_asset_files', file))
    if (file.public_key) {
      const bytes = await r2Get(ADMIN_PORT, 'local-media-public', file.public_key)
      await r2Put(PUBLIC_PORT, 'local-media-public', file.public_key, bytes, file.mime_type)
    }
  }
  return { asset: assets[0], files }
}

async function publish(notes, expectedVersion) {
  const result = await adminApi('/api/publication/publish', {
    method: 'POST',
    body: { correlationId: randomUUID(), notes, expectedVersion },
  })
  expect(result.status === 200, `publish failed: ${result.text.slice(0, 400)}`)
  await mirrorPublication()
  return result.body.data
}

async function rollback(version, expectedVersion, notes) {
  const result = await adminApi('/api/publication/rollback', {
    method: 'POST',
    body: { correlationId: randomUUID(), version, expectedVersion, notes },
  })
  expect(result.status === 200, `rollback failed: ${result.text.slice(0, 400)}`)
  await mirrorPublication()
  return result.body.data
}

async function currentVersion() {
  const body = await adminApi('/api/overview')
  return Number(body.body.data.publication.version)
}

async function previewCatalog() {
  const body = await adminApi('/api/preview')
  expect(body.status === 200, `preview failed: ${body.text.slice(0, 200)}`)
  expect(body.body && typeof body.body === 'object' && body.body.data, 'preview response has no data object')
  expect(body.body.data.catalog?.menu, `preview catalog has no menu: ${body.text.slice(0, 300)}`)
  return body.body.data.catalog
}

function findVariant(catalog, variantId) {
  for (const category of catalog.menu.categories) {
    for (const item of category.items ?? []) {
      const variant = (item.variants ?? []).find((entry) => entry.id === variantId)
      if (variant) return { category, item, variant }
    }
  }
  throw new Error(`variant ${variantId} not found in preview catalog`)
}

async function publicPage(pathname) {
  const response = await fetch(`${PUBLIC_BASE}${pathname}`)
  const text = await response.text()
  expect(response.status === 200, `${pathname}: HTTP ${response.status}`)
  return text
}

async function publicMediaStatus(publicKey, { expectFound = false } = {}) {
  // Local Explorer writes are flushed into the sibling Worker's isolated local
  // scope asynchronously. A positive propagation assertion therefore polls for
  // up to 15 seconds; negative assertions need only one request.
  const attempts = expectFound ? 60 : 1
  let last = 0
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = await fetch(`${PUBLIC_BASE}/media/${publicKey}`, { method: 'HEAD' })
    last = response.status
    if (expectFound ? last === 200 : last !== 404) return last
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  return last
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function mp4Fixture() {
  const ftyp = Buffer.alloc(24)
  ftyp.writeUInt32BE(24, 0)
  ftyp.write('ftyp', 4, 'ascii')
  ftyp.write('isom', 8, 'ascii')
  ftyp.writeUInt32BE(0x200, 12)
  ftyp.write('isom', 16, 'ascii')
  ftyp.write('iso2', 20, 'ascii')
  const free = Buffer.alloc(8)
  free.writeUInt32BE(8, 0)
  free.write('free', 4, 'ascii')
  const payload = Buffer.from('Phase 7 pre-encoded MP4 workflow fixture; no server transcoding is used.')
  const mdat = Buffer.alloc(8 + payload.length)
  mdat.writeUInt32BE(8 + payload.length, 0)
  mdat.write('mdat', 4, 'ascii')
  payload.copy(mdat, 8)
  return Buffer.concat([ftyp, free, mdat])
}

const FIXTURE_DATA = {
  'p7-source.png': Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
    'base64',
  ),
  'p7-source.jpg': Buffer.from(
    '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwcJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPDs0NDT/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigD//2Q==',
    'base64',
  ),
  'p7-optimized.webp': Buffer.from(
    'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA',
    'base64',
  ),
}
FIXTURE_DATA['p7-video.mp4'] = mp4Fixture()

for (const [name, bytes] of Object.entries(FIXTURE_DATA)) {
  fs.writeFileSync(path.join(FIXTURES, name), bytes)
}

async function createUpload({ kind, role, fileName, contentType, bytes, width = null, height = null, durationMs = null, familyId, purpose = 'general' }) {
  const digest = sha256(bytes)
  const created = await adminApi('/api/media-uploads', {
    method: 'POST',
    body: {
      kind,
      role,
      fileName,
      contentType,
      byteSize: bytes.length,
      sha256: digest,
      width,
      height,
      durationMs,
      familyId,
      purpose,
      originalByteSize: bytes.length,
      originalMimeType: contentType,
    },
  })
  expect(created.status === 201, `upload create failed: ${created.text.slice(0, 400)}`)
  const sessionId = created.body.data.sessionId
  const uploaded = await fetch(`${ADMIN_BASE}/api/media-uploads/${sessionId}`, {
    method: 'PUT',
    headers: {
      origin: ADMIN_BASE,
      'x-dev-admin-email': ADMIN_EMAIL,
      'content-type': contentType,
    },
    body: bytes,
  })
  expect(uploaded.status === 200, `upload PUT failed: HTTP ${uploaded.status} ${(await uploaded.text()).slice(0, 400)}`)
  return { sessionId, digest, bytes, contentType, role }
}

async function privateBytes(assetId, role) {
  const response = await fetch(`${ADMIN_BASE}/api/media/${assetId}/bytes${role ? `?role=${role}` : ''}`, {
    headers: { 'x-dev-admin-email': ADMIN_EMAIL },
  })
  return { status: response.status, bytes: Buffer.from(await response.arrayBuffer()), headers: response.headers }
}

async function mediaDetail(assetId) {
  const result = await adminApi(`/api/media/${assetId}`)
  expect(result.status === 200, `media detail failed: ${result.text.slice(0, 400)}`)
  return result.body.data
}

async function mediaPublicKey(assetId) {
  const rows = await d1Query(
    ADMIN_PORT,
    `SELECT public_key FROM media_assets WHERE id = ${sqlLiteral(assetId)} LIMIT 1`,
  )
  expect(rows[0]?.public_key, `media asset ${assetId} has no public key`)
  return rows[0].public_key
}

async function main() {
  const fixtureManifest = Object.entries(FIXTURE_DATA).map(([name, bytes]) => ({
    name,
    byteSize: bytes.length,
    sha256: sha256(bytes),
    mimeType: name.endsWith('.png')
      ? 'image/png'
      : name.endsWith('.jpg')
        ? 'image/jpeg'
        : name.endsWith('.webp')
          ? 'image/webp'
          : 'video/mp4',
  }))

  // Baseline publication: version 0 is a bootstrapping marker, so create v1
  // before testing rollback and later publish/rollback cycles.
  const baselineVersion = await currentVersion()
  expect(baselineVersion === 0 || baselineVersion === 1, `unexpected baseline publication version ${baselineVersion}`)
  let version = baselineVersion
  if (version === 0) {
    const result = await publish('Phase 7 baseline publication', 0)
    version = result.version
  }
  record('baseline publication snapshot available', version >= 1, { version })
  const publicHomeBefore = await publicPage('/')
  record('public home renders from published snapshot', publicHomeBefore.includes('Peri Peri Grill'), {
    bytes: publicHomeBefore.length,
  })

  // Scenario A — price draft, preview, publish, rollback.
  const baselineMenu = await adminApi('/api/menu')
  const dish = baselineMenu.body.data.items.find((item) => item.id === 'chicken-and-rice')
  expect(dish, 'chicken-and-rice dish missing')
  const priceVariant = dish.variants.find((variant) => variant.id === 'chicken-and-rice-variant-price')
  expect(priceVariant, 'price variant missing')
  const originalPrice = priceVariant.priceMadMinor
  const updatedPrice = originalPrice + 100

  const pricePatch = await adminApi(`/api/variants/${priceVariant.id}`, {
    method: 'PATCH',
    body: {
      expectedVersion: priceVariant.version,
      names: { fr: priceVariant.name || 'À la carte' },
      priceMad: String(updatedPrice / 100),
      isAvailable: priceVariant.isAvailable,
      sortOrder: priceVariant.sortOrder,
    },
  })
  record('A: price draft saved with optimistic concurrency', pricePatch.status === 200, {
    status: pricePatch.status,
    from: originalPrice,
    to: updatedPrice,
    response: pricePatch.text.slice(0, 200),
  })
  const previewAfterPrice = await previewCatalog()
  const previewPrice = findVariant(previewAfterPrice, priceVariant.id).variant.priceMadMinor
  record('A: private preview shows drafted price', previewPrice === updatedPrice, {
    expected: updatedPrice,
    actual: previewPrice,
  })

  const pricePublish = await publish('Scenario A — price update', version)
  version = pricePublish.version
  const pricePublicHtml = await publicPage('/menu')
  const newPriceMad = updatedPrice / 100
  record('A: published public menu shows new price', htmlHasPrice(pricePublicHtml, newPriceMad), {
    version,
    expectedText: `${newPriceMad} DH`,
  })

  const priceRollback = await rollback(version - 1, version, 'Scenario A — restore original price')
  version = priceRollback.version
  const rollbackHtml = await publicPage('/menu')
  record('A: rollback restores previous public price', htmlHasPrice(rollbackHtml, originalPrice / 100), {
    version,
    expectedText: `${originalPrice / 100} DH`,
  })

  // Scenario B — hero edit. Also tests publishing again after a rollback.
  const contentBefore = await adminApi('/api/content?locale=fr')
  const heroBlock = contentBefore.body.data.blocks.find((block) => block.id === 'block-home-hero')
  expect(heroBlock, 'hero content block missing')
  const heroEyebrow = 'Phase 7 QA · Agadir Bay'
  const heroPatch = await adminApi(`/api/content/blocks/${heroBlock.id}`, {
    method: 'PATCH',
    body: {
      blockKey: 'hero',
      expectedVersion: heroBlock.version,
      data: { ...heroBlock.data, eyebrow: heroEyebrow },
    },
  })
  record('B: hero draft saved', heroPatch.status === 200, {
    status: heroPatch.status,
    response: heroPatch.text.slice(0, 200),
  })

  let republishAfterRollbackStatus = null
  let republishAfterRollbackBody = ''
  try {
    const result = await publish('Scenario B — hero copy after rollback', version)
    version = result.version
    republishAfterRollbackStatus = 200
  } catch (error) {
    republishAfterRollbackBody = String(error)
  }
  record('B: publish still works after rollback', republishAfterRollbackStatus === 200, {
    status: republishAfterRollbackStatus,
    error: republishAfterRollbackBody.slice(0, 300),
  })

  if (republishAfterRollbackStatus === 200) {
    const heroHtml = await publicPage('/')
    record('B: published hero copy reaches public home', heroHtml.includes(heroEyebrow), {
      expected: heroEyebrow,
    })
  } else {
    record('B: published hero copy reaches public home', false, { blockedBy: 'publish-after-rollback' })
  }

  // Scenario C — hours, overnight period, closure, verification.
  const restaurantPreVerify = (await adminApi('/api/restaurant')).body.data
  const hoursVerification = await adminApi('/api/restaurant/verification/hours', {
    method: 'POST',
    body: {
      ids: restaurantPreVerify.hours.map((hour) => hour.id),
      status: 'verified',
      source: 'Phase 7 local QA fixture',
      notes: 'Local browser/API verification only; not a real business confirmation.',
    },
  })
  record('C: opening hours marked verified', hoursVerification.status === 200, {
    status: hoursVerification.status,
  })

  // Verification increments each opening-hours version; reload before editing.
  const restaurantBefore = (await adminApi('/api/restaurant')).body.data
  const hoursPayload = restaurantBefore.hours.map((hour) => {
    const copy = {
      id: hour.id,
      expectedVersion: hour.version,
      dayOfWeek: hour.dayOfWeek,
      periodIndex: hour.periodIndex,
      opensMinute: hour.opensMinute,
      closesMinute: hour.closesMinute,
      closesNextDay: hour.closesNextDay,
      isClosed: hour.isClosed,
    }
    if (hour.id === 'hours-monday') {
      copy.isClosed = true
      copy.opensMinute = null
      copy.closesMinute = null
      copy.closesNextDay = false
    }
    if (hour.id === 'hours-friday') {
      copy.opensMinute = 1080
      copy.closesMinute = 60
      copy.closesNextDay = true
      copy.isClosed = false
    }
    return copy
  })
  const hoursPatch = await adminApi('/api/restaurant/hours', { method: 'PATCH', body: { days: hoursPayload } })
  record('C: hours with overnight and closed day saved', hoursPatch.status === 200, {
    status: hoursPatch.status,
    response: hoursPatch.text.slice(0, 200),
  })

  const specialDate = '2026-12-25'
  const specialCreate = await adminApi('/api/restaurant/special-hours', {
    method: 'POST',
    body: {
      date: specialDate,
      opensMinute: null,
      closesMinute: null,
      closesNextDay: false,
      isClosed: true,
      reason: 'Phase 7 local closure drill',
    },
  })
  record('C: dated closure stored', specialCreate.status === 201, { status: specialCreate.status })

  if (republishAfterRollbackStatus === 200) {
    const hoursPublish = await publish('Scenario C — hours and closure', version)
    version = hoursPublish.version
    const hoursHtml = await publicPage('/')
    record('C: verified hours and closure copy rendered publicly', hoursHtml.includes('Fermé'), {
      version,
      hasClosedLabel: hoursHtml.includes('Fermé'),
    })
  } else {
    record('C: verified hours and closure copy rendered publicly', false, {
      blockedBy: 'publish-after-rollback',
    })
  }

  // Scenario D — real-format image bytes, private preview, public delivery,
  // reference-safe deletion, and unreferenced deletion.
  const png = FIXTURE_DATA['p7-source.png']
  const imageUpload = await createUpload({
    kind: 'image',
    role: 'image-640',
    fileName: 'p7-qa-image.png',
    contentType: 'image/png',
    bytes: png,
    width: 640,
    height: 480,
    familyId: 'mf_p7image01',
    purpose: 'gallery',
  })
  const imageFinalize = await adminApi('/api/media', {
    method: 'POST',
    body: {
      familyId: 'mf_p7image01',
      sessionIds: [imageUpload.sessionId],
      assetId: 'media-p7-image-qa',
      title: 'Phase 7 QA image',
      altText: 'A locally generated transparent PNG fixture used for delivery verification.',
      provenance: 'illustration',
      ownerConfirmed: false,
      originalByteSize: png.length,
      originalMimeType: 'image/png',
      crop: { preset: 'square', x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
    },
  })
  record('D: image finalized from real PNG bytes', imageFinalize.status === 201, {
    status: imageFinalize.status,
    response: imageFinalize.text.slice(0, 200),
  })
  const imageAsset = await mediaDetail('media-p7-image-qa')
  const imagePublicKey = await mediaPublicKey('media-p7-image-qa')
  record('D: finalized image remains private/staging', imageAsset.status === 'staging', {
    status: imageAsset.status,
    publicKey: imagePublicKey,
  })
  const imagePreview = await privateBytes('media-p7-image-qa', 'image-640')
  record('D: private preview serves exact staged bytes', imagePreview.status === 200 && sha256(imagePreview.bytes) === imageUpload.digest, {
    status: imagePreview.status,
    sha256: sha256(imagePreview.bytes),
    expected: imageUpload.digest,
  })
  const stagingPublicStatus = await publicMediaStatus(imagePublicKey)
  record('D: public delivery refuses staging media key', stagingPublicStatus === 404, {
    status: stagingPublicStatus,
  })

  const contentForGallery = (await adminApi('/api/content?locale=fr')).body.data
  const galleryItem = contentForGallery.gallery[0]
  const galleryPatch = await adminApi(`/api/content/gallery/${galleryItem.id}`, {
    method: 'PATCH',
    body: {
      expectedVersion: galleryItem.version,
      assetId: 'media-p7-image-qa',
      aspect: galleryItem.aspect,
      layoutRole: galleryItem.layoutRole,
      objectPosition: galleryItem.objectPosition,
      zoom: galleryItem.zoom,
      kind: galleryItem.kind,
      sortOrder: galleryItem.sortOrder,
      translations: {
        fr: {
          altText: galleryItem.alt || 'Phase 7 QA image',
          caption: galleryItem.caption || '',
          title: galleryItem.title || '',
          subtitle: galleryItem.subtitle || '',
        },
      },
    },
  })
  record('D: image referenced from gallery draft', galleryPatch.status === 200, {
    status: galleryPatch.status,
    galleryItem: galleryItem.id,
  })

  if (republishAfterRollbackStatus === 200) {
    const imagePublish = await publish('Scenario D — public image', version)
    version = imagePublish.version
    await mirrorMediaAsset('media-p7-image-qa')
    const publishedImageKey = await mediaPublicKey('media-p7-image-qa')
    const publicImageStatus = await publicMediaStatus(publishedImageKey, { expectFound: true })
    record('D: published media served from public bucket', publicImageStatus === 200, {
      status: publicImageStatus,
      publicKey: publishedImageKey,
      version,
    })
    const deleteReferenced = await adminApi('/api/media/media-p7-image-qa/delete', {
      method: 'POST',
      body: { expectedVersion: (await mediaDetail('media-p7-image-qa')).version, reason: 'P7 reference safety' },
    })
    record('D: referenced media cannot be deleted', deleteReferenced.status !== 200, {
      status: deleteReferenced.status,
      body: deleteReferenced.text.slice(0, 200),
    })
  } else {
    record('D: published media served from public bucket', false, { blockedBy: 'publish-after-rollback' })
    record('D: referenced media cannot be deleted', false, { blockedBy: 'publish-after-rollback' })
  }

  const webp = FIXTURE_DATA['p7-optimized.webp']
  const deleteUpload = await createUpload({
    kind: 'image',
    role: 'image-640',
    fileName: 'p7-delete-image.webp',
    contentType: 'image/webp',
    bytes: webp,
    width: 640,
    height: 480,
    familyId: 'mf_p7delete01',
    purpose: 'general',
  })
  const deleteFinalizeBody = {
    familyId: 'mf_p7delete01',
    sessionIds: [deleteUpload.sessionId],
    assetId: 'media-p7-delete-qa',
    title: 'Phase 7 unreferenced image',
    altText: 'A locally generated WebP fixture used to verify safe deletion.',
    provenance: 'illustration',
    crop: { preset: 'original', x: 0, y: 0, width: 1, height: 1 },
  }
  const deleteFinalize = await adminApi('/api/media', { method: 'POST', body: deleteFinalizeBody })
  record('D: WebP fixture finalized for deletion drill', deleteFinalize.status === 201, {
    status: deleteFinalize.status,
  })
  const repeatedFinalize = await adminApi('/api/media', { method: 'POST', body: deleteFinalizeBody })
  record('D: repeated finalization rejected', repeatedFinalize.status === 409, {
    status: repeatedFinalize.status,
    body: repeatedFinalize.text.slice(0, 200),
  })
  if (deleteFinalize.status === 201) {
    const deleteVersion = (await mediaDetail('media-p7-delete-qa')).version
    const deleted = await adminApi('/api/media/media-p7-delete-qa/delete', {
      method: 'POST',
      body: { expectedVersion: deleteVersion, reason: 'P7 unreferenced cleanup' },
    })
    const afterDelete = await privateBytes('media-p7-delete-qa', 'image-640')
    record('D: unreferenced staging asset deleted safely', deleted.status === 200 && afterDelete.status === 404, {
      deleteStatus: deleted.status,
      previewStatusAfterDelete: afterDelete.status,
    })
  } else {
    record('D: unreferenced staging asset deleted safely', false, { blockedBy: 'finalize' })
  }

  // Scenario E — pre-encoded MP4 plus poster, no transcoding service.
  const poster = FIXTURE_DATA['p7-optimized.webp']
  const video = FIXTURE_DATA['p7-video.mp4']
  const posterUpload = await createUpload({
    kind: 'video',
    role: 'poster-640',
    fileName: 'p7-video-poster.webp',
    contentType: 'image/webp',
    bytes: poster,
    width: 640,
    height: 360,
    familyId: 'mf_p7video01',
    purpose: 'gallery',
  })
  const videoUpload = await createUpload({
    kind: 'video',
    role: 'video-720',
    fileName: 'p7-video.mp4',
    contentType: 'video/mp4',
    bytes: video,
    durationMs: 1200,
    familyId: 'mf_p7video01',
    purpose: 'gallery',
  })
  const videoFinalize = await adminApi('/api/media', {
    method: 'POST',
    body: {
      familyId: 'mf_p7video01',
      sessionIds: [posterUpload.sessionId, videoUpload.sessionId],
      assetId: 'media-p7-video-qa',
      title: 'Phase 7 QA video',
      altText: 'A pre-encoded MP4 fixture with a separate poster; no server-side transcoding.',
      provenance: 'illustration',
      crop: { preset: 'original', x: 0, y: 0, width: 1, height: 1 },
    },
  })
  record('E: MP4 + poster finalized without transcoding', videoFinalize.status === 201, {
    status: videoFinalize.status,
    response: videoFinalize.text.slice(0, 200),
  })
  if (videoFinalize.status === 201) {
    const detail = await mediaDetail('media-p7-video-qa')
    const roles = (detail.files ?? []).map((file) => file.role)
    record('E: video roles retained (video + poster)', roles.includes('video-720') && roles.includes('poster-640'), {
      roles,
    })
    const videoPreview = await privateBytes('media-p7-video-qa', 'video-720')
    const posterPreview = await privateBytes('media-p7-video-qa', 'poster-640')
    record(
      'E: private video and poster previews serve exact bytes',
      videoPreview.status === 200 &&
        sha256(videoPreview.bytes) === videoUpload.digest &&
        posterPreview.status === 200 &&
        sha256(posterPreview.bytes) === posterUpload.digest,
      {
        videoStatus: videoPreview.status,
        posterStatus: posterPreview.status,
        videoContentType: videoPreview.headers.get('content-type'),
        posterContentType: posterPreview.headers.get('content-type'),
      },
    )
    const videoPublicKey = await mediaPublicKey('media-p7-video-qa')
    const videoPublicStatus = await publicMediaStatus(videoPublicKey)
    record('E: unreferenced video stays private', videoPublicStatus === 404, {
      status: videoPublicStatus,
      publicKey: videoPublicKey,
    })
  } else {
    record('E: video roles retained (video + poster)', false, { blockedBy: 'finalize' })
    record('E: private video and poster previews serve exact bytes', false, { blockedBy: 'finalize' })
    record('E: unreferenced video stays private', false, { blockedBy: 'finalize' })
  }

  // Security regression checks. In this Worker the local-only development
  // bypass is enabled, so unauthenticated requests fail closed with 503. The
  // separate no-bypass Worker below verifies the production 401/403 paths.
  const deniedByDevWorker = (status) => [401, 403, 503].includes(status)
  const anonymous = await fetch(`${ADMIN_BASE}/api/overview`)
  record('S: anonymous admin API denied', deniedByDevWorker(anonymous.status), {
    status: anonymous.status,
  })
  const unapproved = await fetch(`${ADMIN_BASE}/api/overview`, {
    headers: { 'x-dev-admin-email': 'attacker@example.test' },
  })
  record('S: unapproved email denied', deniedByDevWorker(unapproved.status), {
    status: unapproved.status,
  })
  const fakeJwt = await fetch(`${ADMIN_BASE}/api/overview`, {
    headers: { 'cf-access-jwt-assertion': 'not-a-jwt' },
  })
  record('S: invalid JWT denied', deniedByDevWorker(fakeJwt.status), { status: fakeJwt.status })
  const fakeEmailHeader = await fetch(`${ADMIN_BASE}/api/overview`, {
    headers: { 'cf-access-authenticated-user-email': ADMIN_EMAIL },
  })
  record('S: spoofed Access email header ignored', deniedByDevWorker(fakeEmailHeader.status), {
    status: fakeEmailHeader.status,
  })
  const crossOrigin = await adminApi('/api/featured', {
    method: 'POST',
    headers: { origin: 'https://evil.example' },
    body: { itemIds: ['solo', 'duo', 'trio', 'famille'] },
  })
  record('S: cross-origin mutation rejected', crossOrigin.status !== 200 && crossOrigin.status !== 201, {
    status: crossOrigin.status,
    body: crossOrigin.text.slice(0, 200),
  })
  const privateAnonymous = await fetch(`${ADMIN_BASE}/api/media/media-p7-image-qa/bytes?role=image-640`)
  record('S: private media bytes require admin auth', deniedByDevWorker(privateAnonymous.status), {
    status: privateAnonymous.status,
  })
  const arbitraryPaths = []
  for (const suffix of [
    'public/media/evil/v1/x.png',
    'staging/media-p7-image-qa/v1/image-640.webp',
    '..%2fwrangler.jsonc',
  ]) {
    const result = await fetch(`${PUBLIC_BASE}/media/${suffix}`, { method: 'HEAD' })
    arbitraryPaths.push({ suffix, status: result.status })
  }
  record('S: arbitrary/traversal media paths refused', arbitraryPaths.every((entry) => entry.status === 404), {
    arbitraryPaths,
  })

  const expiredUpload = await createUpload({
    kind: 'image',
    role: 'image-640',
    fileName: 'p7-expired.png',
    contentType: 'image/png',
    bytes: png,
    width: 640,
    height: 480,
    familyId: 'mf_p7expire1',
  })
  await d1Query(
    ADMIN_PORT,
    `UPDATE upload_sessions SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = ${sqlLiteral(expiredUpload.sessionId)}`,
  )
  const expiredPut = await fetch(`${ADMIN_BASE}/api/media-uploads/${expiredUpload.sessionId}`, {
    method: 'PUT',
    headers: {
      origin: ADMIN_BASE,
      'x-dev-admin-email': ADMIN_EMAIL,
      'content-type': 'image/png',
    },
    body: png,
  })
  record('S: expired upload session rejected', expiredPut.status === 409, {
    status: expiredPut.status,
    body: (await expiredPut.text()).slice(0, 200),
  })

  const malformed = await fetch(`${ADMIN_BASE}/api/featured`, {
    method: 'POST',
    headers: {
      origin: ADMIN_BASE,
      'x-dev-admin-email': ADMIN_EMAIL,
      'content-type': 'application/json',
    },
    body: '{"itemIds": ',
  })
  const malformedText = await malformed.text()
  const leaked = ['SQLITE', 'D1_ERROR', 'jwt', 'stack', 'wrangler', 'ADMIN_REVALIDATION_TOKEN'].filter((needle) =>
    malformedText.toLowerCase().includes(needle.toLowerCase()),
  )
  record('S: malformed mutation response leaks no internals', leaked.length === 0, {
    status: malformed.status,
    leaked,
    body: malformedText.slice(0, 200),
  })

  const revalidate = await fetch(`${PUBLIC_BASE}/__admin/revalidate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ version }),
  })
  record('S: public revalidation hook fails closed without token', revalidate.status === 401, {
    status: revalidate.status,
  })

  // Leave the local worker on the clean baseline publication when possible.
  if (version > 1) {
    try {
      const finalRollback = await rollback(1, version, 'Phase 7 — restore baseline publication')
      version = finalRollback.version
      const finalHtml = await publicPage('/')
      record('cleanup: baseline publication restored', version === 1 && finalHtml.includes('Peri Peri Grill'), {
        version,
      })
    } catch (error) {
      record('cleanup: baseline publication restored', false, { error: String(error).slice(0, 300) })
    }
  }

  // QA fixtures are created only in local built-worker state. Record exactly
  // what remains so a future publish cannot silently promote them to a client.
  let qaAssetRows = []
  try {
    qaAssetRows = await d1Query(
      ADMIN_PORT,
      `SELECT id, status, public_key, staging_key FROM media_assets
        WHERE id LIKE 'media-p7-%' OR id LIKE 'mf_p7%' ORDER BY id`,
    )
  } catch (error) {
    record('fixture audit: local QA asset inventory readable', false, { error: String(error).slice(0, 300) })
  }
  const baselineHtml = `${await publicPage('/')}${await publicPage('/menu')}`
  record(
    'fixture audit: QA markers absent from restored public pages',
    !/media-p7-|mf_p7|p7-(?:qa|source|optimized|expired|video)|phase 7 qa/i.test(baselineHtml),
    { assetCount: qaAssetRows.length },
  )

  const removableQaAssets = qaAssetRows.filter((row) => row.status === 'staging')
  for (const row of removableQaAssets) {
    try {
      const detail = await mediaDetail(row.id)
      const deleted = await adminApi(`/api/media/${row.id}/delete`, {
        method: 'POST',
        body: {
          expectedVersion: detail.version,
          reason: 'Phase 7 QA fixture cleanup — unreferenced staging asset',
        },
      })
      record(`fixture cleanup: ${row.id} removed from local staging`, deleted.status === 200, {
        status: deleted.status,
      })
    } catch (error) {
      record(`fixture cleanup: ${row.id} removed from local staging`, false, {
        error: String(error).slice(0, 300),
      })
    }
  }
  const retainedQaAssets = qaAssetRows.filter((row) => row.status !== 'staging')
  record(
    'fixture audit: retained QA assets are classified, not client media',
    retainedQaAssets.every((row) => row.id.startsWith('media-p7-')),
    {
      retained: retainedQaAssets.map(({ id, status, public_key: publicKey }) => ({ id, status, publicKey })),
      note: 'Published QA assets remain in ignored local snapshots and are blocked in strict-release publication checks.',
    },
  )

  const summary = {
    generatedAt: new Date().toISOString(),
    scope: 'local-built-workers',
    publicBase: PUBLIC_BASE,
    adminBase: ADMIN_BASE,
    fixtures: fixtureManifest,
    qaAssetAudit: qaAssetRows,
    steps,
    failures,
    finalPublicationVersion: version,
  }
  fs.writeFileSync(path.join(OUT, 'scenarios.json'), `${JSON.stringify(summary, null, 2)}\n`)
  console.log(JSON.stringify({ steps: steps.length, failures: failures.length, finalPublicationVersion: version }, null, 2))
  if (failures.length > 0) process.exitCode = 1
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
