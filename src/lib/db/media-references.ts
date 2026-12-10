import { MenuValidationError } from './menu-errors'
import { queryAll } from './read'
import type { D1Database, D1PreparedStatement } from './types'

export interface MediaReferenceInput {
  assetId: string
  field: string
  surface: string
}

/**
 * Usage rows are rebuilt from the owning editor so archive/delete checks and
 * the Médiathèque usage list cannot drift from the current draft state.
 */
export async function prepareMediaReferences(
  db: D1Database,
  referenceType: string,
  referenceId: string,
  references: readonly MediaReferenceInput[],
  allowedKinds: readonly ('image' | 'video')[] = ['image', 'video'],
): Promise<D1PreparedStatement[]> {
  const unique = new Map<string, MediaReferenceInput>()
  for (const reference of references) {
    if (!reference.assetId) continue
    unique.set(`${reference.assetId}:${reference.field}:${reference.surface}`, reference)
  }
  for (const reference of unique.values()) {
    const rows = await queryAll<{ id: string; kind: string; status: string }>(
      db,
      `SELECT id, kind, status FROM media_assets WHERE id = ? LIMIT 1`,
      [reference.assetId],
    )
    const asset = rows[0]
    if (!asset || asset.status === 'archived' || !allowedKinds.includes(asset.kind as 'image' | 'video')) {
      throw new MenuValidationError('Référence de média invalide.')
    }
  }
  const now = new Date().toISOString()
  const statements: D1PreparedStatement[] = [
    db
      .prepare(`DELETE FROM media_references WHERE reference_type = ? AND reference_id = ?`)
      .bind(referenceType, referenceId),
  ]
  for (const reference of unique.values()) {
    statements.push(
      db
        .prepare(
          `INSERT INTO media_references
             (id, asset_id, reference_type, reference_id, field_name, surface, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          `mref-${crypto.randomUUID()}`,
          reference.assetId,
          referenceType,
          referenceId,
          reference.field,
          reference.surface,
          now,
        ),
    )
  }
  return statements
}

export function clearMediaReferences(
  db: D1Database,
  referenceType: string,
  referenceId: string,
): D1PreparedStatement {
  return db
    .prepare(`DELETE FROM media_references WHERE reference_type = ? AND reference_id = ?`)
    .bind(referenceType, referenceId)
}
