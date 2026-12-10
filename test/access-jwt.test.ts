import { generateKeyPair, jwtVerify, SignJWT, type CryptoKey } from 'jose'
import { describe, expect, it } from 'vitest'
import {
  AccessDeniedError,
  verifyCloudflareAccessAssertion,
  type JwtVerifier,
} from '../src/lib/auth/cloudflare-access'
import { readAdminAccessSettings } from '../src/lib/contracts/admin-access'

const { privateKey, publicKey } = await generateKeyPair('RS256')
const { privateKey: otherPrivateKey } = await generateKeyPair('RS256')

const settings = readAdminAccessSettings({
  APP_ENV: 'production',
  ADMIN_ALLOWED_EMAILS: 'owner@example.com',
  CF_ACCESS_TEAM_DOMAIN: 'example.cloudflareaccess.com',
  CF_ACCESS_AUD: 'aud-example',
})

function verifierFor(key: CryptoKey | Uint8Array): JwtVerifier {
  return async (token, options) => {
    const result = await jwtVerify(token, key, {
      issuer: options.issuer,
      audience: options.audience,
      algorithms: options.algorithms,
      clockTolerance: options.clockTolerance,
    })
    return { payload: result.payload as Record<string, unknown> }
  }
}

interface TokenOptions {
  issuer?: string
  audience?: string
  expiresAt?: string | number
  protectedHeader?: Record<string, unknown>
}

async function signedToken(
  claims: Record<string, unknown>,
  options: TokenOptions = {},
  key: CryptoKey | Uint8Array = privateKey,
): Promise<string> {
  let jwt = new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT', ...options.protectedHeader })
    .setIssuer(options.issuer ?? 'https://example.cloudflareaccess.com')
    .setAudience(options.audience ?? 'aud-example')
  if (options.expiresAt !== undefined) jwt = jwt.setExpirationTime(options.expiresAt)
  return jwt.sign(key)
}

describe('real Cloudflare Access JWT verification', () => {
  it('accepts a signed, unexpired token for an exact approved email', async () => {
    const token = await signedToken({ email: 'owner@example.com' }, { expiresAt: '1h' })
    const identity = await verifyCloudflareAccessAssertion(token, settings, verifierFor(publicKey))
    expect(identity).toEqual({ email: 'owner@example.com', source: 'cloudflare-access' })
  })

  it('rejects a valid signed token for an unapproved email', async () => {
    const token = await signedToken({ email: 'other@example.com' }, { expiresAt: '1h' })
    await expect(
      verifyCloudflareAccessAssertion(token, settings, verifierFor(publicKey)),
    ).rejects.toMatchObject({ reason: 'email-not-allowed' })
  })

  it('rejects a token with an invalid signature', async () => {
    const token = await signedToken({ email: 'owner@example.com' }, { expiresAt: '1h' }, otherPrivateKey)
    await expect(
      verifyCloudflareAccessAssertion(token, settings, verifierFor(publicKey)),
    ).rejects.toBeInstanceOf(AccessDeniedError)
  })

  it('rejects an expired token', async () => {
    const token = await signedToken(
      { email: 'owner@example.com' },
      { expiresAt: Math.floor(Date.now() / 1000) - 30 },
    )
    await expect(
      verifyCloudflareAccessAssertion(token, settings, verifierFor(publicKey)),
    ).rejects.toBeInstanceOf(AccessDeniedError)
  })

  it('rejects a token with the wrong audience', async () => {
    const token = await signedToken(
      { email: 'owner@example.com' },
      { audience: 'wrong-audience', expiresAt: '1h' },
    )
    await expect(
      verifyCloudflareAccessAssertion(token, settings, verifierFor(publicKey)),
    ).rejects.toBeInstanceOf(AccessDeniedError)
  })

  it('rejects a token with the wrong issuer', async () => {
    const token = await signedToken(
      { email: 'owner@example.com' },
      { issuer: 'https://evil.example.com', expiresAt: '1h' },
    )
    await expect(
      verifyCloudflareAccessAssertion(token, settings, verifierFor(publicKey)),
    ).rejects.toBeInstanceOf(AccessDeniedError)
  })

  it('rejects a signed token with no email claim', async () => {
    const token = await signedToken({ sub: 'user-1' }, { expiresAt: '1h' })
    await expect(
      verifyCloudflareAccessAssertion(token, settings, verifierFor(publicKey)),
    ).rejects.toMatchObject({ reason: 'email-missing' })
  })

  it('rejects a token with a non-string email claim', async () => {
    const token = await signedToken({ email: 123 }, { expiresAt: '1h' })
    await expect(
      verifyCloudflareAccessAssertion(token, settings, verifierFor(publicKey)),
    ).rejects.toMatchObject({ reason: 'email-missing' })
  })

  it('rejects an unsigned or symmetric-algorithm token', async () => {
    const secret = new TextEncoder().encode('a'.repeat(32))
    const token = await signedToken(
      { email: 'owner@example.com' },
      { protectedHeader: { alg: 'HS256' }, expiresAt: '1h' },
      secret,
    )
    await expect(
      verifyCloudflareAccessAssertion(token, settings, verifierFor(publicKey)),
    ).rejects.toBeInstanceOf(AccessDeniedError)
  })
})
