import path from 'node:path'

// One ignored default; callers may choose an external directory.
export function artifactPath(...segments) {
  return path.resolve(process.env.PERI_ARTIFACTS_DIR || '.artifacts', ...segments)
}
