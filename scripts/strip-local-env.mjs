import { readdir, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const root = process.cwd()
const buildDirs = ['dist', 'admin/dist']
const localEnvName = /^\.dev\.vars(?:\..+)?$|^\.env(?:\..+)?$/

async function exists(target) {
  try {
    await stat(target)
    return true
  } catch {
    return false
  }
}

async function walk(directory) {
  const found = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) found.push(...(await walk(full)))
    else if (localEnvName.test(entry.name)) found.push(full)
  }
  return found
}

let removed = 0
for (const buildDir of buildDirs) {
  const absolute = path.join(root, buildDir)
  if (!(await exists(absolute))) continue
  for (const file of await walk(absolute)) {
    await rm(file, { force: true })
    removed += 1
  }
}

console.log(`Local env files removed from build output: ${removed}`)
