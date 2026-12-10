import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { queryAll, readCurrentPublishedSite } from '../src/lib/db/read'
import { publishSite, updateVariantPrice } from '../src/lib/db/mutations'
import { checkPublication, rollbackPublication } from '../src/lib/db/publication-admin'
import {
  approveTranslations,
  readTranslationOverview,
  setLocalePublished,
} from '../src/lib/db/translations-admin'
import { updateDish } from '../src/lib/db/menu-admin'
import type { CloudflareEnv } from '../src/lib/db/types'

const appEnv = env as unknown as CloudflareEnv
const db = appEnv.DB!
const actor = {
  email: 'owner@example.test',
  source: 'access-jwt' as const,
  correlationId: '00000000-0000-4000-8000-000000000001',
}

describe('Multilingual D1 lifecycle, approval gate, publishing & rollback', () => {
  it('seeds EN and AR as machine + needs_review=1 and never auto-approves on save', async () => {
    const overview = await readTranslationOverview(db)
    const en = overview.locales.find((l) => l.locale === 'en')
    const ar = overview.locales.find((l) => l.locale === 'ar')
    expect(en?.isPublished).toBe(false)
    expect(ar?.isPublished).toBe(false)
    const missingEn = overview.items.filter((i) => i.locale === 'en' && i.translationStatus === 'missing')
    expect(missingEn).toEqual([])
    const missingAr = overview.items.filter((i) => i.locale === 'ar' && i.translationStatus === 'missing')
    expect(missingAr).toEqual([])
    expect((en?.machine ?? 0) + (en?.needsReview ?? 0)).toBeGreaterThan(0)
    expect((ar?.machine ?? 0) + (ar?.needsReview ?? 0)).toBeGreaterThan(0)

    const dishRows = await queryAll<{ version: number; category_id: string; sort_order: number }>(
      db,
      `SELECT version, category_id, sort_order FROM menu_items WHERE id = 'solo' LIMIT 1`,
    )
    const solo = dishRows[0]!
    await updateDish(
      db,
      'solo',
      {
        expectedVersion: solo.version,
        categoryId: solo.category_id,
        names: { en: 'Solo Platter', ar: 'طبق سولو' },
        descriptions: { en: 'Updated EN description', ar: 'وصف محدث باللغة العربية' },
        servesLabels: { en: '1 person', ar: 'شخص واحد' },
        badges: {},
        sortOrder: solo.sort_order,
        isAvailable: true,
        portionCount: 1,
        imageAssetId: null,
      },
      actor,
    )

    const saved = await queryAll<{ locale: string; translation_status: string; needs_review: number }>(
      db,
      `SELECT locale, translation_status, needs_review FROM menu_item_translations WHERE item_id = 'solo' AND locale IN ('en', 'ar')`,
    )
    for (const row of saved) {
      expect(row.translation_status).toBe('machine')
      expect(row.needs_review).toBe(1)
    }
  })

  it('blocks publishing an active non-default locale with unreviewed translations, then publishes and rolls back cleanly', async () => {
    // 1. Publish baseline French-only snapshot first
    const baseline = await publishSite(
      appEnv,
      { correlationId: crypto.randomUUID(), notes: 'FR baseline before multilingual' },
      actor.email,
    )
    const baselineSnapshot = await readCurrentPublishedSite(appEnv)
    expect(baselineSnapshot?.supportedLocales).toEqual(['fr'])

    // 2. Activate EN while translations are still machine/needs_review -> checkPublication must block
    await setLocalePublished(db, actor, {
      locale: 'en',
      isPublished: true,
      correlationId: crypto.randomUUID(),
    })
    const issueText = (issue: unknown) =>
      typeof issue === 'string' ? issue : String((issue as { message?: string })?.message ?? '')
    const blocked = await checkPublication(appEnv)
    expect(blocked.ok).toBe(false)
    expect(blocked.issues.some((msg) => issueText(msg).includes('locale:en'))).toBe(true)

    // 3. Explicitly approve all EN & AR items, activate AR, and verify shared price edit does not invalidate translations
    const overview = await readTranslationOverview(db)
    for (const loc of ['en', 'ar'] as const) {
      const items = overview.items
        .filter((i) => i.locale === loc)
        .map((i) => ({ entityType: i.entityType, entityId: i.entityId }))
      await approveTranslations(db, actor, {
        locale: loc,
        items,
        status: 'reviewed',
        correlationId: crypto.randomUUID(),
      })
    }
    await setLocalePublished(db, actor, {
      locale: 'ar',
      isPublished: true,
      correlationId: crypto.randomUUID(),
    })

    // Shared price change on solo-variant-price must not mark EN/AR stale
    const variantRow = await queryAll<{ version: number; price_mad_minor: number }>(
      db,
      `SELECT version, price_mad_minor FROM menu_item_variants WHERE id = 'solo-variant-price' LIMIT 1`,
    )
    await updateVariantPrice(
      db,
      {
        variantId: 'solo-variant-price',
        expectedVersion: variantRow[0]!.version,
        priceMadMinor: variantRow[0]!.price_mad_minor + 100,
        correlationId: crypto.randomUUID(),
      },
      actor.email,
    )

    const ready = await checkPublication(appEnv)
    expect(ready.issues.filter((msg) => issueText(msg).includes('locale:'))).toEqual([])

    const multi = await publishSite(
      appEnv,
      { correlationId: crypto.randomUUID(), notes: 'Publish FR + EN + AR' },
      actor.email,
    )
    const activeSnapshot = await readCurrentPublishedSite(appEnv)
    expect(activeSnapshot?.version).toBe(multi.version)
    expect(activeSnapshot?.supportedLocales).toEqual(['fr', 'en', 'ar'])

    // 4. Rollback to FR-only baseline restores supportedLocales and previous content
    await rollbackPublication(appEnv, baseline.version, multi.version, actor)
    const rolledBack = await readCurrentPublishedSite(appEnv)
    expect(rolledBack?.version).toBe(baseline.version)
    expect(rolledBack?.supportedLocales).toEqual(['fr'])
  })

  it('marks dependent translations as needs_review=1 when French source text changes', async () => {
    // Approve EN and AR for 'solo' dish
    await approveTranslations(db, actor, {
      locale: 'en',
      items: [{ entityType: 'menu_item', entityId: 'solo' }],
      status: 'reviewed',
      correlationId: crypto.randomUUID(),
    })
    await approveTranslations(db, actor, {
      locale: 'ar',
      items: [{ entityType: 'menu_item', entityId: 'solo' }],
      status: 'reviewed',
      correlationId: crypto.randomUUID(),
    })

    const approvedRows = await queryAll<{ locale: string; needs_review: number }>(
      db,
      `SELECT locale, needs_review FROM menu_item_translations WHERE item_id = 'solo' AND locale IN ('en', 'ar')`,
    )
    for (const row of approvedRows) {
      expect(row.needs_review).toBe(0)
    }

    // Now update the French source text
    const dishRows = await queryAll<{ version: number; category_id: string; sort_order: number }>(
      db,
      `SELECT version, category_id, sort_order FROM menu_items WHERE id = 'solo' LIMIT 1`,
    )
    const solo = dishRows[0]!
    await updateDish(
      db,
      'solo',
      {
        expectedVersion: solo.version,
        categoryId: solo.category_id,
        names: { fr: 'Plat Solo Braisé' },
        descriptions: { fr: 'Nouveau descriptif français braisé aux épices douces' },
        servesLabels: {},
        badges: {},
        sortOrder: solo.sort_order,
        isAvailable: true,
        portionCount: 1,
        imageAssetId: null,
      },
      actor,
    )

    // Verify EN and AR were automatically marked as needs_review=1
    const invalidatedRows = await queryAll<{ locale: string; needs_review: number }>(
      db,
      `SELECT locale, needs_review FROM menu_item_translations WHERE item_id = 'solo' AND locale IN ('en', 'ar')`,
    )
    for (const row of invalidatedRows) {
      expect(row.needs_review).toBe(1)
    }
  })
})
