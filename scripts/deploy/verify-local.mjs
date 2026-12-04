// Local-only deployment regression tests. No Cloudflare requests or credentials.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { parse as yaml } from 'yaml'
import { parse as jsonc } from 'jsonc-parser'

const root = process.cwd()
const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'peri-deploy-'))
fs.mkdirSync(path.join(fixture, 'scripts/deploy'), { recursive: true })
fs.mkdirSync(path.join(fixture, 'admin'), { recursive: true })
for (const file of ['scripts/deploy/prepare-config.mjs', 'wrangler.deploy.example.jsonc', 'admin/wrangler.example.jsonc']) {
  fs.copyFileSync(path.join(root, file), path.join(fixture, file))
}
const settings = {
  DEPLOY_ENV: 'staging', PUBLIC_HOSTNAME: 'staging.example.com', ADMIN_HOSTNAME: 'admin-staging.example.com',
  CLOUDFLARE_ZONE_NAME: 'example.com', D1_DATABASE_NAME: 'periperigrill-staging',
  D1_DATABASE_ID: '00000000-0000-4000-8000-000000000001', PUBLICATION_STATE_KV_ID: '0'.repeat(32),
  CONTENT_SNAPSHOTS_BUCKET: 'snapshots-staging', MEDIA_PUBLIC_BUCKET: 'media-public-staging', MEDIA_STAGING_BUCKET: 'media-private-staging',
  PUBLIC_WORKER_NAME: 'periperigrill-public-staging', ADMIN_WORKER_NAME: 'periperigrill-admin-staging',
  PUBLIC_SITE_URL: 'https://staging.example.com', ADMIN_BASE_URL: 'https://admin-staging.example.com',
  ADMIN_ALLOWED_EMAILS: 'owner@example.com', CF_ACCESS_TEAM_DOMAIN: 'example.cloudflareaccess.com', CF_ACCESS_AUD: 'fixture-audience',
}
function prepare(overrides = {}) {
  return spawnSync(process.execPath, ['scripts/deploy/prepare-config.mjs'], {
    cwd: fixture, env: { ...process.env, ...settings, ...overrides }, encoding: 'utf8',
  })
}
try {
  assert.equal(prepare().status, 0)
  const pub = jsonc(fs.readFileSync(path.join(fixture, 'wrangler.deploy.jsonc'), 'utf8'))
  const admin = jsonc(fs.readFileSync(path.join(fixture, 'admin/wrangler.jsonc'), 'utf8'))
  assert.equal(pub.d1_databases[0].database_id, admin.d1_databases[0].database_id)
  assert.equal(pub.kv_namespaces[0].id, admin.kv_namespaces[0].id)
  assert.equal(admin.services[0].service, pub.name)
  for (const config of [pub, admin]) {
    assert.equal(config.preview_urls, false)
    assert.equal(config.workers_dev, false)
    assert.equal(config.assets.run_worker_first, true)
    assert.equal(config.vars.ADMIN_REVALIDATION_TOKEN, undefined)
    assert.equal(config.routes[0].custom_domain, true)
    assert.ok(!config.routes[0].pattern.includes('*'))
  }
  for (const invalid of [
    { DEPLOY_ENV: 'local' }, { D1_DATABASE_ID: '' }, { PUBLICATION_STATE_KV_ID: 'placeholder' },
    { PUBLIC_WORKER_NAME: 'periperigrill-public-production' }, { MEDIA_PUBLIC_BUCKET: 'media-production' },
    { PUBLIC_SITE_URL: 'https://staging.example.com:8443' }, { ADMIN_ALLOWED_EMAILS: '*@example.com' },
    { CF_ACCESS_TEAM_DOMAIN: 'https://example.cloudflareaccess.com' }, { ADMIN_HOSTNAME: 'other.example.net' },
  ]) assert.notEqual(prepare(invalid).status, 0, JSON.stringify(invalid))
  const workflow = yaml(fs.readFileSync('.github/workflows/cd.yml', 'utf8'))
  assert.deepEqual(Object.keys(workflow.on), ['workflow_dispatch'])
  assert.equal(workflow.concurrency['cancel-in-progress'], false)
  assert.equal(workflow.jobs['deploy-staging'].env.PUBLIC_GA4_MEASUREMENT_ID, '')
  assert.equal(workflow.jobs['deploy-staging'].env.PUBLIC_GA4_ENV, 'staging')
  assert.equal(workflow.jobs['deploy-production'].env.PUBLIC_GA4_MEASUREMENT_ID, '${{ vars.PUBLIC_GA4_MEASUREMENT_ID }}')
  assert.equal(workflow.jobs['deploy-production'].env.PUBLIC_GA4_ENV, '${{ vars.PUBLIC_GA4_ENV }}')
  const preflight = workflow.jobs.preflight.steps.find((step) => step.id === 'validate').run
  assert.ok(preflight.includes('.head_branch == "main"'))
  assert.ok(preflight.includes('gh api --paginate'))
  assert.ok(preflight.includes('.head_sha == env.RELEASE_SHA'))
  assert.ok(preflight.includes('"$ENABLE_REMOTE_DEPLOY" == "true"'))
  assert.ok(preflight.includes('git merge-base --is-ancestor'))
  assert.ok(preflight.includes('DEPLOY-PRODUCTION'))
  assert.ok(preflight.includes('APPLY-MIGRATIONS'))
  assert.ok(workflow.jobs['deploy-production'].needs.includes('deploy-staging'))
  for (const env of ['staging', 'production']) {
    const job = workflow.jobs[`deploy-${env}`]
    assert.equal(job.environment, env)
    const steps = job.steps
    const retained = steps.findIndex((step) => step.uses?.startsWith('actions/upload-artifact@'))
    const migration = steps.findIndex((step) => step.run?.includes('migrations apply'))
    const deploy = steps.findIndex((step) => step.run?.includes('wrangler deploy --config'))
    assert.ok(retained >= 0 && retained < migration && migration < deploy)
    assert.ok(steps.some((step) => step.run?.includes('smoke-test.mjs')))
  }
  console.log('PASS: config bindings, nine unsafe-config cases, YAML and release safeguards.')
  fs.copyFileSync('scripts/deploy/smoke-test.mjs', path.join(fixture, 'smoke-test.mjs'))
  fs.mkdirSync(path.join(fixture, 'admin/dist/client/_astro'), { recursive: true })
  fs.writeFileSync(path.join(fixture, 'admin/dist/client/_astro/fixture.js'), '')
  fs.mkdirSync(path.join(fixture, 'dist/client/_astro'), { recursive: true })
  fs.writeFileSync(path.join(fixture, 'dist/client/_astro/fixture.js'), '')
  fs.writeFileSync(path.join(fixture, 'mock.mjs'), `
    globalThis.fetch = async (input, options) => {
      const url = new URL(input);
      const headers = new Headers(options.headers);
      const hasToken = headers.has('CF-Access-Client-Secret');
      if(options.redirect !== 'manual') throw Error('Redirects must not forward credentials');
      if (url.hostname.startsWith('admin-')) {
        if(hasToken || headers.has('CF-Access-Client-Id')) throw Error('Website credentials leaked to admin');
        if (process.env.SMOKE_CASE === 'exposed') return new Response('private data');
        const location = process.env.SMOKE_CASE === 'bad-redirect' ? 'https://example.com/' : 'https://example.cloudflareaccess.com/cdn-cgi/access/login/example';
        return new Response(null, {status:302, headers:{location}});
      }
      if(process.env.DEPLOY_ENV === 'staging') {
        if(!hasToken && process.env.SMOKE_CASE !== 'website-exposed') return new Response(null, {status:403});
        if(hasToken && (headers.get('CF-Access-Client-Id') !== 'test-client-id' || headers.get('CF-Access-Client-Secret') !== 'test-client-secret')) throw Error('Incorrect website credentials');
        if(hasToken && process.env.SMOKE_CASE === 'token-refused') return new Response(null, {status:403});
      } else if(hasToken) throw Error('Staging credentials leaked to production');
      if (url.pathname === '/robots.txt') return new Response('Allow: /\\nSitemap: https://staging.example.com/sitemap.xml');
      if (url.pathname === '/sitemap.xml') return new Response(['/', '/en', '/ar', '/menu', '/en/menu', '/ar/menu'].map(p=>'<loc>https://staging.example.com'+p+'</loc>').join(''));
      return new Response('https://staging.example.com');
    };
  `)
  for (const scenario of ['protected', 'exposed', 'bad-redirect', 'website-exposed', 'token-refused', 'missing-token', 'production']) {
    const result = spawnSync(process.execPath, ['--import', './mock.mjs', 'smoke-test.mjs'], {
      cwd: fixture, encoding: 'utf8', env: { ...process.env, ...settings, SMOKE_CASE: scenario,
        DEPLOY_ENV: scenario === 'production' ? 'production' : 'staging',
        STAGING_ACCESS_CLIENT_ID: 'test-client-id',
        STAGING_ACCESS_CLIENT_SECRET: scenario === 'missing-token' ? '' : 'test-client-secret',
      },
    })
    assert.equal(result.status === 0, ['protected', 'production'].includes(scenario), result.stderr)
  }
  console.log('PASS: seven smoke scenarios; staging service authentication, private path denial, credential isolation, production without tokens.')
  // Opt-in integration check using synthetic identifiers, restoring local configs.
  if (process.argv.includes('--build')) {
    const configs = ['wrangler.deploy.jsonc', 'admin/wrangler.jsonc']
    const saved = configs.map((file) => fs.existsSync(file) ? fs.readFileSync(file) : null)
    try {
      assert.equal(prepare().status, 0)
      for (const file of configs) fs.copyFileSync(path.join(fixture, file), path.join(root, file))
      for (const script of ['build', 'build:admin', 'deploy:dry-run']) {
        const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', script], {
          cwd: root, shell: process.platform === 'win32', stdio: 'inherit',
          env: { ...process.env, ...settings, ASTRO_TELEMETRY_DISABLED: '1', CLOUDFLARE_CONFIG_PATH: 'wrangler.deploy.jsonc', ADMIN_CLOUDFLARE_CONFIG_PATH: './wrangler.jsonc' },
        })
        assert.equal(result.status, 0, script)
      }
      for (const file of ['dist/server/wrangler.json', 'admin/dist/server/wrangler.json']) {
        const config = jsonc(fs.readFileSync(file, 'utf8'))
        assert.equal(config.vars.APP_ENV, 'staging')
        assert.equal(config.workers_dev, false)
        assert.equal(config.preview_urls, false)
        assert.equal(config.d1_databases[0].database_id, settings.D1_DATABASE_ID)
      }
      console.log('PASS: synthetic staging builds and both Wrangler dry runs; generated configs verified.')
    } finally {
      configs.forEach((file, index) => saved[index] === null ? fs.rmSync(file, { force: true }) : fs.writeFileSync(file, saved[index]))
    }
  }
} finally {
  fs.rmSync(fixture, { recursive: true, force: true })
}
