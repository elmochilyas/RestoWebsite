import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const root = process.cwd()

async function walk(directory) {
  const entries = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) entries.push(...(await walk(fullPath)))
    else entries.push(fullPath)
  }
  return entries
}

async function verify(label, clientDir, { publicCrawl = false } = {}) {
  try {
    await stat(clientDir)
  } catch {
    console.error(`${clientDir} introuvable. Lancez le build correspondant avant la vérification.`)
    return false
  }

  const files = await walk(clientDir)
  const relative = files.map((file) => path.relative(clientDir, file).replaceAll('\\', '/'))
  const forbidden = []

  for (const file of relative) {
    if (file.includes('server/')) forbidden.push(`${file}: code serveur publié`)
    if (file.endsWith('.map')) forbidden.push(`${file}: source map publiée`)
    if (file === 'wrangler.json' || file === '.dev.vars' || file.endsWith('/.dev.vars')) {
      forbidden.push(`${file}: configuration secrète publiée`)
    }
    if (publicCrawl && (file === 'robots.txt' || /^sitemap(?:-index)?(?:-\d+)?\.xml$/.test(file))) {
      forbidden.push(`${file}: directive de crawl statique publiée au lieu de l’endpoint SSR`)
    }
  }

  const assetsignore = await readFile(path.join(clientDir, '.assetsignore'), 'utf8').catch(() => '')
  for (const required of ['wrangler.json', '.dev.vars']) {
    if (!assetsignore.split(/\r?\n/).includes(required)) {
      forbidden.push(`.assetsignore: ${required} manquant`)
    }
  }

  let totalBytes = 0
  let largest = { file: '', bytes: 0 }
  for (const [index, file] of files.entries()) {
    const bytes = (await stat(file)).size
    totalBytes += bytes
    if (bytes > largest.bytes) largest = { file: relative[index] ?? '', bytes }
  }

  console.log(`${label}: ${files.length} fichiers, ${(totalBytes / 1024 / 1024).toFixed(2)} MiB`)
  console.log(`  plus gros fichier: ${largest.file} (${(largest.bytes / 1024).toFixed(1)} KiB)`)

  if (forbidden.length > 0) {
    for (const issue of forbidden) console.error(`ERREUR [${label}]: ${issue}`)
    return false
  }
  console.log(`  OK: aucun serveur, source map ni secret publié dans ${path.relative(root, clientDir)}.`)
  return true
}

const publicOk = await verify('Artifacts publics', path.join(root, 'dist', 'client'), { publicCrawl: true })
const adminOk = await verify('Artifacts admin', path.join(root, 'admin', 'dist', 'client'))
if (!publicOk || !adminOk) process.exit(1)
