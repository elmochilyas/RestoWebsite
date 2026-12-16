/**
 * Structural subset of Cloudflare bindings used by this project. Keeping these
 * local avoids injecting Workers globals into Astro's DOM-oriented typings.
 */
export interface D1Result<T> {
  results: T[] | null
  success: boolean
  meta: { changes?: number }
}

export interface D1PreparedStatement {
  bind(...values: (string | number | null | Uint8Array)[]): D1PreparedStatement
  all<T>(): Promise<D1Result<T>>
  run(): Promise<D1Result<unknown>>
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement
  batch(statements: D1PreparedStatement[]): Promise<D1Result<unknown>[]>
}

export interface R2ObjectMetadata {
  key: string
  size: number
  httpMetadata?: { contentType?: string }
  customMetadata?: Record<string, string>
}

export interface R2StoredObject extends R2ObjectMetadata {
  text(): Promise<string>
  arrayBuffer(): Promise<ArrayBuffer>
}

export interface R2Bucket {
  get(key: string): Promise<R2StoredObject | null>
  head(key: string): Promise<R2ObjectMetadata | null>
  delete(key: string): Promise<void>
  put(
    key: string,
    value: string | Uint8Array | ArrayBuffer,
    options?: {
      httpMetadata?: { contentType?: string }
      customMetadata?: Record<string, string>
    },
  ): Promise<unknown>
}

export interface KVNamespace {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<unknown>
}

export interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>
}

export interface CloudflareEnv {
  DB?: D1Database
  CONTENT_SNAPSHOTS?: R2Bucket
  MEDIA_PUBLIC?: R2Bucket
  MEDIA_STAGING?: R2Bucket
  PUBLICATION_STATE?: KVNamespace
  PUBLIC_WORKER?: Fetcher
  ASSETS?: Fetcher
  APP_ENV?: string
  PUBLIC_SITE_URL?: string
  PUBLIC_ANALYTICS_ENABLED?: string
  PUBLIC_ANALYTICS_MEASUREMENT_ID?: string
  DEFAULT_LOCALE?: string
  ADMIN_BASE_URL?: string
  ADMIN_ALLOWED_EMAILS?: string
  AUTH_MODE?: string
  ADMIN_REVALIDATION_TOKEN?: string
  CF_ACCESS_TEAM_DOMAIN?: string
  CF_ACCESS_AUD?: string
  ALLOW_DEV_AUTH_BYPASS?: string
}

export interface PublicationPointer {
  version: number
  snapshotKey: string
  checksumSha256: string
  publishedAt: string
}

export interface PublishResult extends PublicationPointer {
  immutable: true
}

export class DataConflictError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DataConflictError'
  }
}

export class SnapshotValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SnapshotValidationError'
  }
}
