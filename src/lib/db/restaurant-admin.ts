import { validateOpeningPeriod } from '../contracts/hours'
import {
  type FactVerificationUpdateInput,
  type HoursVerificationUpdateInput,
  type LinkVerificationUpdateInput,
  type RestaurantDetailsUpdateInput,
  type RestaurantLinkCreateInput,
  type RestaurantLinkUpdateInput,
  type RestaurantHoursUpdateInput,
  type SpecialHourCreateInput,
  type SpecialHourUpdateInput,
} from '../contracts/restaurant-admin'
import { httpsUrlSchema } from '../contracts/schemas'
import {
  auditStatement,
  changed,
  draftStatement,
  getRow,
  recordId,
  revisionStatement,
  type AdminActor,
} from './menu-admin'
import { MenuNotFoundError, MenuValidationError } from './menu-errors'
import { queryAll } from './read'
import { DataConflictError, type D1Database, type D1PreparedStatement } from './types'

interface RestaurantRow {
  id: string
  phone_display: string
  phone_normalized: string
  timezone: string
  default_locale: string
  status: string
  version: number
}

interface TranslationRow {
  locale: string
  name: string
  location_name: string
  city: string
  tagline: string
  address: string
  description: string
  translation_status: string
}

interface LinkRow {
  id: string
  kind: string
  url: string
  label: string
  sort_order: number
  is_verified: number
  verification_source: string
  verified_at: string | null
  needs_rechecking: number
  status: string
  version: number
}

interface HoursRow {
  id: string
  day_of_week: number
  period_index: number
  opens_minute: number | null
  closes_minute: number | null
  closes_next_day: number
  is_closed: number
  is_verified: number
  verification_source: string
  verified_at: string | null
  needs_rechecking: number
  status: string
  version: number
}

interface SpecialHourRow {
  id: string
  date: string
  opens_minute: number | null
  closes_minute: number | null
  closes_next_day: number
  is_closed: number
  reason: string
  is_verified: number
  verification_source: string
  verified_at: string | null
  needs_rechecking: number
  status: string
  version: number
}

interface FactRow {
  id: string
  entity_type: string
  entity_id: string
  field_name: string
  current_value: string
  source: string
  notes: string
  verified_at: string | null
  status: string
  version: number
}

function toBoolean(value: number | null | undefined): boolean {
  return value === 1
}

function verificationState(row: {
  is_verified: number
  needs_rechecking: number
}): 'verified' | 'needs_rechecking' | 'unverified' {
  if (toBoolean(row.is_verified) && !toBoolean(row.needs_rechecking)) return 'verified'
  if (toBoolean(row.needs_rechecking)) return 'needs_rechecking'
  return 'unverified'
}

function verificationColumns(
  status: 'verified' | 'needs_rechecking' | 'unverified',
  source: string,
  actor: AdminActor,
  now: string,
): { isVerified: number; needsRechecking: number; source: string; verifiedAt: string | null; verifiedBy: string } {
  return {
    isVerified: status === 'verified' ? 1 : 0,
    needsRechecking: status === 'needs_rechecking' ? 1 : 0,
    source,
    verifiedAt: status === 'verified' ? now : null,
    verifiedBy: status === 'verified' ? actor.email : '',
  }
}

export interface AdminRestaurantState {
  details: {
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
  links: Array<{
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
  }>
  hours: Array<{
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
  }>
  specialHours: Array<{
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
  }>
  facts: Array<{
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
  }>
}

export async function readAdminRestaurant(db: D1Database): Promise<AdminRestaurantState> {
  const [restaurantRows, translations, links, hours, specialHours, facts, drafts] = await Promise.all([
    queryAll<RestaurantRow>(db, `SELECT * FROM restaurant ORDER BY id LIMIT 1`),
    queryAll<TranslationRow>(db, `SELECT * FROM restaurant_translations ORDER BY locale`),
    queryAll<LinkRow>(db, `SELECT * FROM restaurant_links ORDER BY sort_order, id`),
    queryAll<HoursRow>(db, `SELECT * FROM opening_hours ORDER BY day_of_week, period_index`),
    queryAll<SpecialHourRow>(db, `SELECT * FROM special_opening_hours WHERE status <> 'archived' ORDER BY date, id`),
    queryAll<FactRow>(db, `SELECT * FROM business_fact_verifications ORDER BY entity_type, entity_id, field_name`),
    queryAll<{ entity_type: string; entity_id: string }>(db, `SELECT entity_type, entity_id FROM admin_draft_changes`),
  ])

  const restaurant = restaurantRows[0]
  if (!restaurant) throw new MenuValidationError('Restaurant introuvable.')
  const fr = translations.find((row) => row.locale === 'fr') ?? translations[0]
  if (!fr) throw new MenuValidationError('Traduction du restaurant introuvable.')
  const draftKeys = new Set(drafts.map((row) => `${row.entity_type}:${row.entity_id}`))

  return {
    details: {
      id: restaurant.id,
      name: fr.name,
      locationName: fr.location_name,
      city: fr.city,
      tagline: fr.tagline,
      address: fr.address,
      description: fr.description,
      phoneDisplay: restaurant.phone_display,
      phoneNormalized: restaurant.phone_normalized,
      timezone: restaurant.timezone,
      defaultLocale: restaurant.default_locale,
      status: restaurant.status,
      version: restaurant.version,
      hasUnpublishedChanges: draftKeys.has(`restaurant_details:${restaurant.id}`),
    },
    links: links.map((link) => ({
      id: link.id,
      kind: link.kind,
      url: link.url,
      label: link.label,
      sortOrder: link.sort_order,
      isVerified: toBoolean(link.is_verified),
      verificationSource: link.verification_source ?? '',
      verifiedAt: link.verified_at ?? null,
      needsRechecking: toBoolean(link.needs_rechecking),
      status: link.status,
      version: link.version,
      hasUnpublishedChanges: draftKeys.has(`restaurant_link:${link.id}`),
    })),
    hours: hours.map((hour) => ({
      id: hour.id,
      dayOfWeek: hour.day_of_week,
      periodIndex: hour.period_index,
      opensMinute: hour.opens_minute,
      closesMinute: hour.closes_minute,
      closesNextDay: toBoolean(hour.closes_next_day),
      isClosed: toBoolean(hour.is_closed),
      isVerified: toBoolean(hour.is_verified),
      verificationSource: hour.verification_source ?? '',
      verifiedAt: hour.verified_at ?? null,
      needsRechecking: toBoolean(hour.needs_rechecking),
      status: hour.status,
      version: hour.version,
      hasUnpublishedChanges: draftKeys.has(`opening_hour:${hour.id}`),
    })),
    specialHours: specialHours.map((hour) => ({
      id: hour.id,
      date: hour.date,
      opensMinute: hour.opens_minute,
      closesMinute: hour.closes_minute,
      closesNextDay: toBoolean(hour.closes_next_day),
      isClosed: toBoolean(hour.is_closed),
      reason: hour.reason,
      isVerified: toBoolean(hour.is_verified),
      verificationSource: hour.verification_source ?? '',
      verifiedAt: hour.verified_at ?? null,
      needsRechecking: toBoolean(hour.needs_rechecking),
      status: hour.status,
      version: hour.version,
      hasUnpublishedChanges: draftKeys.has(`special_hour:${hour.id}`),
    })),
    facts: facts.map((fact) => ({
      id: fact.id,
      entityType: fact.entity_type,
      entityId: fact.entity_id,
      fieldName: fact.field_name,
      currentValue: fact.current_value,
      status: fact.status,
      source: fact.source,
      notes: fact.notes,
      verifiedAt: fact.verified_at,
      version: fact.version,
      hasUnpublishedChanges: draftKeys.has(`business_fact:${fact.id}`),
    })),
  }
}

export async function updateRestaurantDetails(
  db: D1Database,
  input: RestaurantDetailsUpdateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<RestaurantRow>(db, `SELECT * FROM restaurant ORDER BY id LIMIT 1`, [])
  if (!current) throw new MenuNotFoundError('Restaurant introuvable.')
  if (current.version !== input.expectedVersion) {
    throw new DataConflictError('Les informations ont été modifiées entre-temps. Rechargez la page.')
  }
  const existingTranslations = await queryAll<TranslationRow>(
    db,
    `SELECT * FROM restaurant_translations ORDER BY locale`,
  )
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE restaurant SET phone_display = ?, phone_normalized = ?, timezone = ?, default_locale = ?,
                status = 'draft', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(
        input.phoneDisplay,
        input.phoneNormalized,
        input.timezone,
        input.defaultLocale,
        nextVersion,
        now,
        current.id,
        input.expectedVersion,
      ),
  ]

  for (const [locale, value] of Object.entries(input.translations)) {
    statements.push(
      db
        .prepare(
          `INSERT INTO restaurant_translations
             (restaurant_id, locale, name, location_name, city, tagline, address, description,
              translation_status, version, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'reviewed', 1, ?)
           ON CONFLICT(restaurant_id, locale) DO UPDATE SET
             name = excluded.name,
             location_name = excluded.location_name,
             city = excluded.city,
             tagline = excluded.tagline,
             address = excluded.address,
             description = excluded.description,
             translation_status = 'reviewed',
             version = restaurant_translations.version + 1,
             updated_at = excluded.updated_at`,
        )
        .bind(
          current.id,
          locale,
          value.name ?? '',
          value.locationName ?? '',
          value.city ?? '',
          value.tagline ?? '',
          value.address ?? '',
          value.description ?? '',
          now,
        ),
    )
  }

  statements.push(
    draftStatement(db, 'restaurant_details', current.id, nextVersion, actor, 'restaurant.details.update', now),
    revisionStatement(
      db,
      actor,
      'restaurant_details',
      current.id,
      'fr',
      'restaurant.details.update',
      { details: current, translations: existingTranslations },
      input,
      now,
    ),
    auditStatement(db, actor, 'restaurant.details.update', 'restaurant', current.id, 'success', {}, now),
  )

  const results = await db.batch(statements)
  if (!changed(results[0])) throw new DataConflictError('Les informations ont été modifiées entre-temps.')
  return { id: current.id, version: nextVersion }
}

export async function createRestaurantLink(
  db: D1Database,
  input: RestaurantLinkCreateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  httpsUrlSchema.parse(input.url)
  const existing = await getRow<{ id: string }>(
    db,
    `SELECT id FROM restaurant_links WHERE kind = ? LIMIT 1`,
    [input.kind],
  )
  if (existing) throw new MenuValidationError('Ce type de lien existe déjà.')
  const id = recordId('link')
  const now = new Date().toISOString()
  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO restaurant_links
           (id, kind, url, label, is_verified, sort_order, status, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, ?, 'draft', 1, ?, ?)`,
      )
      .bind(id, input.kind, input.url, input.label, input.sortOrder, now, now),
    draftStatement(db, 'restaurant_link', id, 1, actor, 'restaurant.link.create', now),
    revisionStatement(db, actor, 'restaurant_link', id, '', 'restaurant.link.create', {}, input, now),
    auditStatement(db, actor, 'restaurant.link.create', 'restaurant_link', id, 'success', {}, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('Le lien n’a pas pu être créé.')
  return { id, version: 1 }
}

export async function updateRestaurantLink(
  db: D1Database,
  id: string,
  input: RestaurantLinkUpdateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<LinkRow>(db, `SELECT * FROM restaurant_links WHERE id = ? LIMIT 1`, [id])
  if (!current) throw new MenuNotFoundError('Lien introuvable.')
  if (current.version !== input.expectedVersion) {
    throw new DataConflictError('Ce lien a été modifié entre-temps. Rechargez la page.')
  }
  httpsUrlSchema.parse(input.url)
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const results = await db.batch([
    db
      .prepare(
        `UPDATE restaurant_links SET url = ?, label = ?, sort_order = ?, status = 'draft',
                version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(input.url, input.label, input.sortOrder, nextVersion, now, id, input.expectedVersion),
    draftStatement(db, 'restaurant_link', id, nextVersion, actor, 'restaurant.link.update', now),
    revisionStatement(db, actor, 'restaurant_link', id, '', 'restaurant.link.update', current, input, now),
    auditStatement(db, actor, 'restaurant.link.update', 'restaurant_link', id, 'success', {}, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('Ce lien a été modifié entre-temps.')
  return { id, version: nextVersion }
}

export async function updateRestaurantHours(
  db: D1Database,
  input: RestaurantHoursUpdateInput,
  actor: AdminActor,
): Promise<Array<{ id: string; version: number }>> {
  const currentRows = await queryAll<HoursRow>(db, `SELECT * FROM opening_hours ORDER BY day_of_week, period_index`)
  const byId = new Map(currentRows.map((row) => [row.id, row]))
  const now = new Date().toISOString()
  const updates: Array<{ id: string; version: number }> = []
  const statements: D1PreparedStatement[] = []

  for (const day of input.days) {
    const current = byId.get(day.id)
    if (!current) throw new MenuNotFoundError('Horaire introuvable.')
    if (current.version !== day.expectedVersion) {
      throw new DataConflictError('Les horaires ont été modifiés entre-temps. Rechargez la page.')
    }
    validateOpeningPeriod({
      id: day.id,
      dayOfWeek: day.dayOfWeek as 0 | 1 | 2 | 3 | 4 | 5 | 6,
      periodIndex: day.periodIndex,
      opensMinute: day.opensMinute,
      closesMinute: day.closesMinute,
      closesNextDay: day.closesNextDay,
      isClosed: day.isClosed,
      isVerified: false,
    })
    const nextVersion = current.version + 1
    updates.push({ id: day.id, version: nextVersion })
    statements.push(
      db
        .prepare(
          `UPDATE opening_hours SET day_of_week = ?, period_index = ?, opens_minute = ?, closes_minute = ?,
                  closes_next_day = ?, is_closed = ?, status = 'draft', version = ?, updated_at = ?
            WHERE id = ? AND version = ?`,
        )
        .bind(
          day.dayOfWeek,
          day.periodIndex,
          day.opensMinute,
          day.closesMinute,
          day.closesNextDay ? 1 : 0,
          day.isClosed ? 1 : 0,
          nextVersion,
          now,
          day.id,
          day.expectedVersion,
        ),
      draftStatement(db, 'opening_hour', day.id, nextVersion, actor, 'restaurant.hours.update', now),
      revisionStatement(db, actor, 'opening_hour', day.id, '', 'restaurant.hours.update', current, day, now),
      auditStatement(db, actor, 'restaurant.hours.update', 'opening_hour', day.id, 'success', {}, now),
    )
  }

  const results = await db.batch(statements)
  for (let index = 0; index < input.days.length; index += 1) {
    if (!changed(results[index * 4])) {
      throw new DataConflictError('Les horaires ont été modifiés entre-temps.')
    }
  }
  return updates
}

function validateSpecialTimes(input: {
  opensMinute: number | null
  closesMinute: number | null
  closesNextDay: boolean
  isClosed: boolean
}): void {
  validateOpeningPeriod({
    id: 'special',
    dayOfWeek: 0,
    periodIndex: 0,
    opensMinute: input.opensMinute,
    closesMinute: input.closesMinute,
    closesNextDay: input.closesNextDay,
    isClosed: input.isClosed,
    isVerified: false,
  })
}

export async function createSpecialHour(
  db: D1Database,
  input: SpecialHourCreateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  validateSpecialTimes(input)
  const duplicate = await getRow<{ id: string }>(
    db,
    `SELECT id FROM special_opening_hours WHERE date = ? AND status <> 'archived' LIMIT 1`,
    [input.date],
  )
  if (duplicate) throw new MenuValidationError('Une exception existe déjà pour cette date.')
  const id = recordId('special')
  const now = new Date().toISOString()
  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO special_opening_hours
           (id, date, opens_minute, closes_minute, closes_next_day, is_closed, reason, is_verified,
            status, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'draft', 1, ?, ?)`,
      )
      .bind(
        id,
        input.date,
        input.opensMinute,
        input.closesMinute,
        input.closesNextDay ? 1 : 0,
        input.isClosed ? 1 : 0,
        input.reason,
        now,
        now,
      ),
    draftStatement(db, 'special_hour', id, 1, actor, 'restaurant.special.create', now),
    revisionStatement(db, actor, 'special_hour', id, '', 'restaurant.special.create', {}, input, now),
    auditStatement(db, actor, 'restaurant.special.create', 'special_hour', id, 'success', {}, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('L’exception n’a pas pu être créée.')
  return { id, version: 1 }
}

export async function updateSpecialHour(
  db: D1Database,
  id: string,
  input: SpecialHourUpdateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<SpecialHourRow>(
    db,
    `SELECT * FROM special_opening_hours WHERE id = ? AND status <> 'archived' LIMIT 1`,
    [id],
  )
  if (!current) throw new MenuNotFoundError('Exception introuvable.')
  if (current.version !== input.expectedVersion) {
    throw new DataConflictError('Cette exception a été modifiée entre-temps.')
  }
  validateSpecialTimes(input)
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const results = await db.batch([
    db
      .prepare(
        `UPDATE special_opening_hours SET opens_minute = ?, closes_minute = ?, closes_next_day = ?,
                is_closed = ?, reason = ?, status = 'draft', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(
        input.opensMinute,
        input.closesMinute,
        input.closesNextDay ? 1 : 0,
        input.isClosed ? 1 : 0,
        input.reason,
        nextVersion,
        now,
        id,
        input.expectedVersion,
      ),
    draftStatement(db, 'special_hour', id, nextVersion, actor, 'restaurant.special.update', now),
    revisionStatement(db, actor, 'special_hour', id, '', 'restaurant.special.update', current, input, now),
    auditStatement(db, actor, 'restaurant.special.update', 'special_hour', id, 'success', {}, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('Cette exception a été modifiée entre-temps.')
  return { id, version: nextVersion }
}

export async function archiveSpecialHour(
  db: D1Database,
  id: string,
  expectedVersion: number,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<SpecialHourRow>(
    db,
    `SELECT * FROM special_opening_hours WHERE id = ? AND status <> 'archived' LIMIT 1`,
    [id],
  )
  if (!current) throw new MenuNotFoundError('Exception introuvable.')
  if (current.version !== expectedVersion) {
    throw new DataConflictError('Cette exception a été modifiée entre-temps.')
  }
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const results = await db.batch([
    db
      .prepare(
        `UPDATE special_opening_hours SET status = 'archived', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(nextVersion, now, id, expectedVersion),
    draftStatement(db, 'special_hour', id, nextVersion, actor, 'restaurant.special.archive', now),
    revisionStatement(db, actor, 'special_hour', id, '', 'restaurant.special.archive', current, { archived: true }, now),
    auditStatement(db, actor, 'restaurant.special.archive', 'special_hour', id, 'success', {}, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('Cette exception a été modifiée entre-temps.')
  return { id, version: nextVersion }
}

export async function updateFactVerification(
  db: D1Database,
  id: string,
  input: FactVerificationUpdateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<FactRow>(db, `SELECT * FROM business_fact_verifications WHERE id = ? LIMIT 1`, [id])
  if (!current) throw new MenuNotFoundError('Fait à vérifier introuvable.')
  if (current.version !== input.expectedVersion) {
    throw new DataConflictError('Cette vérification a été modifiée entre-temps.')
  }
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const verifiedAt = input.status === 'verified' ? now : null
  const results = await db.batch([
    db
      .prepare(
        `UPDATE business_fact_verifications SET status = ?, current_value = ?, source = ?, notes = ?,
                verified_at = ?, verified_by = ?, version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(
        input.status,
        input.currentValue,
        input.source,
        input.notes,
        verifiedAt,
        input.status === 'verified' ? actor.email : '',
        nextVersion,
        now,
        id,
        input.expectedVersion,
      ),
    draftStatement(db, 'business_fact', id, nextVersion, actor, 'restaurant.fact.verify', now),
    revisionStatement(db, actor, 'business_fact', id, '', 'restaurant.fact.verify', current, input, now),
    auditStatement(db, actor, 'restaurant.fact.verify', 'business_fact', id, 'success', { status: input.status }, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('Cette vérification a été modifiée entre-temps.')
  return { id, version: nextVersion }
}

export async function updateHoursVerification(
  db: D1Database,
  input: HoursVerificationUpdateInput,
  actor: AdminActor,
): Promise<Array<{ id: string; version: number }>> {
  const rows = await queryAll<HoursRow>(
    db,
    `SELECT * FROM opening_hours WHERE id IN (${input.ids.map(() => '?').join(', ')}) ORDER BY day_of_week`,
    input.ids,
  )
  if (rows.length !== input.ids.length) throw new MenuNotFoundError('Horaires sélectionnés introuvables.')
  const flags = verificationColumns(input.status, input.source, actor, new Date().toISOString())
  const now = new Date().toISOString()
  const statements: D1PreparedStatement[] = []
  const updates: Array<{ id: string; version: number }> = []
  for (const row of rows) {
    const nextVersion = row.version + 1
    updates.push({ id: row.id, version: nextVersion })
    statements.push(
      db
        .prepare(
          `UPDATE opening_hours SET is_verified = ?, needs_rechecking = ?, verification_source = ?,
                  verified_at = ?, verified_by = ?, status = 'draft', version = ?, updated_at = ?
            WHERE id = ? AND version = ?`,
        )
        .bind(
          flags.isVerified,
          flags.needsRechecking,
          flags.source,
          flags.verifiedAt,
          flags.verifiedBy,
          nextVersion,
          now,
          row.id,
          row.version,
        ),
      draftStatement(db, 'opening_hour', row.id, nextVersion, actor, 'restaurant.hours.verify', now),
      revisionStatement(db, actor, 'opening_hour', row.id, '', 'restaurant.hours.verify', {
        status: verificationState(row),
        source: row.verification_source,
      }, input, now),
      auditStatement(db, actor, 'restaurant.hours.verify', 'opening_hour', row.id, 'success', { status: input.status }, now),
    )
  }
  const results = await db.batch(statements)
  for (let index = 0; index < rows.length; index += 1) {
    if (!changed(results[index * 4])) throw new DataConflictError('Les horaires ont été modifiés entre-temps.')
  }
  return updates
}

export async function updateLinkVerification(
  db: D1Database,
  id: string,
  input: LinkVerificationUpdateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<LinkRow>(db, `SELECT * FROM restaurant_links WHERE id = ? LIMIT 1`, [id])
  if (!current) throw new MenuNotFoundError('Lien introuvable.')
  if (current.version !== input.expectedVersion) {
    throw new DataConflictError('Ce lien a été modifié entre-temps.')
  }
  const now = new Date().toISOString()
  const flags = verificationColumns(input.status, input.source, actor, now)
  const nextVersion = current.version + 1
  const results = await db.batch([
    db
      .prepare(
        `UPDATE restaurant_links SET is_verified = ?, needs_rechecking = ?, verification_source = ?,
                verified_at = ?, verified_by = ?, status = 'draft', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(
        flags.isVerified,
        flags.needsRechecking,
        flags.source,
        flags.verifiedAt,
        flags.verifiedBy,
        nextVersion,
        now,
        id,
        input.expectedVersion,
      ),
    draftStatement(db, 'restaurant_link', id, nextVersion, actor, 'restaurant.link.verify', now),
    revisionStatement(db, actor, 'restaurant_link', id, '', 'restaurant.link.verify', {
      status: verificationState(current),
      source: current.verification_source,
    }, input, now),
    auditStatement(db, actor, 'restaurant.link.verify', 'restaurant_link', id, 'success', { status: input.status }, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('Ce lien a été modifié entre-temps.')
  return { id, version: nextVersion }
}
