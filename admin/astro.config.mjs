import { defineConfig } from 'astro/config'
import cloudflare from '@astrojs/cloudflare'
import react from '@astrojs/react'
import { fileURLToPath } from 'node:url'

const ADMIN_BASE_URL = process.env.ADMIN_BASE_URL || 'http://localhost:4322'
const ADMIN_CONFIG_PATH = process.env.ADMIN_CLOUDFLARE_CONFIG_PATH || './wrangler.local.jsonc'

// Separate Astro root and Worker for the protected administration area.
// Run commands with `--root admin`; the public site keeps the root config.
export default defineConfig({
  srcDir: 'src',
  outDir: 'dist',
  publicDir: 'public',
  site: ADMIN_BASE_URL,
  // Required so the Cloudflare adapter emits an on-demand Worker rather than
  // an assets-only deployment.
  output: 'server',
  adapter: cloudflare({
    // This is the Wrangler config path, resolved relative to the admin root.
    configPath: ADMIN_CONFIG_PATH,
    // Use the same local database as the root migration command.
    persistState: { path: process.env.PERI_QA_STATE_DIR || fileURLToPath(new URL('../.wrangler/state', import.meta.url)) },
    imageService: 'compile',
    // Avoid executing workerd for prerendering on machines where the local
    // binary is blocked by policy. Deployed Workers still run in workerd.
    prerenderEnvironment: 'node',
  }),
  // No application sessions; Cloudflare Access owns authentication sessions.
  session: false,
  integrations: [react()],
})
