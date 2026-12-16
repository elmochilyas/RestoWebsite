import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import { cacheCloudflare } from '@astrojs/cloudflare/cache';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

const PUBLIC_SITE_URL = process.env.PUBLIC_SITE_URL || 'http://localhost:4321';
const CLOUDFLARE_CONFIG_PATH = process.env.CLOUDFLARE_CONFIG_PATH;

// https://astro.build/config
export default defineConfig({
  site: PUBLIC_SITE_URL,
  // Public pages render on the Worker from the validated immutable snapshot so
  // owner publications appear on the live site without a manual rebuild.
  output: 'server',
  adapter: cloudflare({
    // Cloudflare Images is a paid service; keep image handling at build time.
    imageService: 'compile',
    ...(process.env.PERI_QA_STATE_DIR ? { persistState: { path: process.env.PERI_QA_STATE_DIR } } : {}),
    // Pre-render with Node so the local build works where workerd execution is
    // restricted by machine policy. On-demand Workers still target workerd.
    prerenderEnvironment: 'node',
    ...(CLOUDFLARE_CONFIG_PATH ? { configPath: CLOUDFLARE_CONFIG_PATH } : {}),
  }),
  // No sessions are needed. This avoids provisioning an unused KV namespace.
  session: false,
  cache: { provider: cacheCloudflare() },
  // Sitemap and robots.txt are SSR endpoints driven by the configured public
  // origin, so a build can never bake localhost or a developer hostname into
  // crawl directives.
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
    // Keep consent and analytics modules as external same-origin assets. The
    // production CSP intentionally does not allow inline scripts.
    build: {
      assetsInlineLimit: 0,
    },
    // Keep React island dependencies in one optimizer generation. Without this,
    // `astro dev` can discover react-icons/md mid-request and briefly render
    // two React module identities, producing a one-off hook/context 500.
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react-dom/server',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'lucide-react',
        'react-icons/md',
        'react-icons/si',
        'motion/react',
      ],
    },
  },
});
