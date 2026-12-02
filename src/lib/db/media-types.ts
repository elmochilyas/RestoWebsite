export interface MediaSessionRow {
  id: string
  kind: 'image' | 'video'
  expected_byte_size: number
  expected_mime_type: string
  expected_sha256: string
  status: 'pending' | 'uploaded' | 'finalized' | 'expired' | 'cancelled'
  expires_at: string
  created_at: string
  updated_at: string
  actor_email: string
  correlation_id: string
  role: string
  family_id: string
  file_name: string
  width: number | null
  height: number | null
  duration_ms: number | null
  staging_key: string
  verified_sha256: string
  verified_byte_size: number
}

export interface MediaAssetRowLike {
  id: string
  kind: 'image' | 'video'
  public_key: string
  staging_key: string
  legacy_key: string
  placeholder_key: string
  sha256: string
  mime_type: string
  byte_size: number
  width: number | null
  height: number | null
  duration_ms: number | null
  verification_status: 'unverified' | 'generated-placeholder' | 'verified'
  status: 'staging' | 'published' | 'archived'
  version: number
  created_at: string
  updated_at: string
  title: string
  is_decorative: number
  provenance:
    | 'illustration'
    | 'restaurant-photo-unverified'
    | 'restaurant-photo-owner-confirmed'
    | 'temporary-placeholder'
  source_asset_id: string | null
  family_id: string
  crop_json: string
  original_byte_size: number
  original_mime_type: string
  uploaded_by: string
  finalized_at: string
  published_at: string
  archived_from_status: string
  revoked_at: string | null
  revocation_reason: string
  alt_text?: string
  caption?: string
  reference_count?: number
}

export interface MediaFileRow {
  id: string
  asset_id: string
  role: string
  kind: 'image' | 'video' | 'poster'
  width: number | null
  height: number | null
  mime_type: string
  byte_size: number
  sha256: string
  staging_key: string
  public_key: string
  is_primary: number
  sort_order: number
  created_at: string
}

export interface MediaLibraryItem {
  id: string
  kind: 'image' | 'video'
  title: string
  altText: string
  caption: string
  familyId: string
  sourceAssetId: string | null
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
  revokedAt: string | null
  referenceCount: number
  previewPath: string
}
