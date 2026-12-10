/// <reference types="@cloudflare/vitest-plugin/types" />

declare module 'cloudflare:workers' {
  interface ProvidedEnv {
    DB: import('../src/lib/db/types').D1Database
    CONTENT_SNAPSHOTS: import('../src/lib/db/types').R2Bucket
    MEDIA_PUBLIC: import('../src/lib/db/types').R2Bucket
    MEDIA_STAGING: import('../src/lib/db/types').R2Bucket
    PUBLICATION_STATE: import('../src/lib/db/types').KVNamespace
    TEST_MIGRATIONS: import('cloudflare:test').D1Migration[]
  }

  export const env: ProvidedEnv
}
