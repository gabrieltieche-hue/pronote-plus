import assert from 'node:assert/strict'
import { once } from 'node:events'
import http from 'node:http'
import test from 'node:test'

process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'test-jwt-secret-abcdefghijklmnopqrstuvwxyz'
process.env.ENCRYPTION_KEY = 'test-encryption-key-abcdefghijklmnopqrstuvwxyz'

const { default: app, __test } = await import('../server/index.js')

const identity = {
  url: 'https://demo.index-education.net/pronote',
  username: 'demo-user',
  password: 'demo-password',
  kind: 'student',
}

async function withServer(fn) {
  const server = http.createServer(app)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()
  try {
    await fn(`http://127.0.0.1:${port}`)
  } finally {
    server.close()
    await once(server, 'close')
  }
}

function mockRes() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this },
  }
}

test('encrypted blob round-trip restores credentials and deviceUUID', () => {
  const token = __test.createSessionToken(identity)
  const decoded = __test.decodeSessionToken(token)

  assert.equal(decoded.url, identity.url)
  assert.equal(decoded.username, identity.username)
  assert.equal(decoded.password, identity.password)
  assert.equal(decoded.kind, identity.kind)
  assert.equal(
    decoded.deviceUUID,
    __test.deriveDeviceUUID(identity.url, identity.username, identity.kind),
  )
  // sub opaque : ne contient ni identifiant ni URL.
  assert.ok(decoded.sub)
  assert.ok(!decoded.sub.includes(identity.username))

  // Expiration alignée sur TOKEN_TTL (7 j par défaut).
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
  assert.equal(payload.exp - payload.iat, __test.TOKEN_TTL_SECONDS)
  assert.equal(__test.TOKEN_TTL_SECONDS, 7 * 24 * 60 * 60)
})

test('token survives loss of every in-memory cache (stateless)', () => {
  const token = __test.createSessionToken(identity)
  __test.sessionCache.clear()
  // Aucune Map d'auth ne doit exister : le décodage ne dépend que des clés.
  assert.equal(__test.authSessions, undefined)
  assert.equal(__test.decodeSessionToken(token).username, identity.username)
})

test('tampered or expired tokens are rejected', () => {
  const token = __test.createSessionToken(identity)
  const [header, payload, signature] = token.split('.')

  const flippedSignature = `${header}.${payload}.${signature.slice(0, -1)}${signature.endsWith('A') ? 'B' : 'A'}`
  assert.throws(() => __test.decodeSessionToken(flippedSignature))

  const forgedPayload = Buffer.from(JSON.stringify({ sub: 'x', enc: { iv: 'a', tag: 'b', data: 'c' } })).toString('base64url')
  assert.throws(() => __test.decodeSessionToken(`${header}.${forgedPayload}.${signature}`))

  const expired = __test.createSessionToken(identity, { expiresInSeconds: -10 })
  assert.throws(() => __test.decodeSessionToken(expired), /expired/i)

  assert.throws(() => __test.decodeSessionToken('not-a-token'))
})

test('deviceUUID is stable per student, unique across students, UUID v4-like', () => {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
  const first = __test.deriveDeviceUUID(identity.url, identity.username, identity.kind)

  assert.match(first, uuidPattern)
  // Stable d'une connexion à l'autre, slash final indifférent.
  assert.equal(__test.deriveDeviceUUID(identity.url, identity.username, identity.kind), first)
  assert.equal(__test.deriveDeviceUUID(`${identity.url}/`, identity.username, identity.kind), first)
  // Unique par (url, username, kind).
  assert.notEqual(__test.deriveDeviceUUID(identity.url, 'other-user', identity.kind), first)
  assert.notEqual(__test.deriveDeviceUUID('https://autre.index-education.net/pronote', identity.username, identity.kind), first)
  assert.notEqual(__test.deriveDeviceUUID(identity.url, identity.username, 'parent'), first)
})

test('TOKEN_TTL parsing is explicit and bounded', () => {
  assert.equal(__test.parseTokenTtlSeconds('7d'), 7 * 86400)
  assert.equal(__test.parseTokenTtlSeconds('12h'), 12 * 3600)
  assert.equal(__test.parseTokenTtlSeconds('30m'), 30 * 60)
  assert.equal(__test.parseTokenTtlSeconds('3600'), 3600)
  assert.throws(() => __test.parseTokenTtlSeconds('nimporte-quoi'))
  assert.throws(() => __test.parseTokenTtlSeconds('0'))
  assert.throws(() => __test.parseTokenTtlSeconds('31d'))
})

test('session cookie options are HttpOnly, Lax, /api, aligned on TOKEN_TTL', () => {
  const options = __test.sessionCookieOptions()
  assert.equal(__test.SESSION_COOKIE_NAME, 'pronoteplus_session')
  assert.equal(options.httpOnly, true)
  assert.equal(options.sameSite, 'lax')
  assert.equal(options.path, '/api')
  assert.equal(options.maxAge, __test.TOKEN_TTL_SECONDS * 1000)
  // Secure uniquement en production (ici NODE_ENV=test).
  assert.equal(options.secure, false)

  const calls = []
  const res = {
    cookie: (...args) => calls.push(['cookie', ...args]),
    clearCookie: (...args) => calls.push(['clearCookie', ...args]),
  }
  __test.setSessionCookie(res, 'token-value')
  __test.clearSessionCookie(res)
  assert.deepEqual(calls[0], ['cookie', 'pronoteplus_session', 'token-value', options])
  assert.equal(calls[1][0], 'clearCookie')
  assert.equal(calls[1][1], 'pronoteplus_session')
  assert.equal(calls[1][2].path, '/api')
  assert.equal(calls[1][2].httpOnly, true)
  assert.equal(calls[1][2].maxAge, undefined)
})

test('cookie parsing and cookie-only token extraction (Bearer ignored)', () => {
  assert.deepEqual(__test.parseCookies('a=1; pronoteplus_session=abc%20def; b=2'), {
    a: '1',
    pronoteplus_session: 'abc def',
    b: '2',
  })
  assert.deepEqual(__test.parseCookies(undefined), {})

  // C1 cookie-only : seul le cookie HttpOnly compte, un en-tête Bearer
  // même présent est ignoré (changement volontaire, audit sécurité).
  const both = { headers: { authorization: 'Bearer bearer-tok', cookie: 'pronoteplus_session=cookie-tok' } }
  assert.equal(__test.extractCookieToken(both), 'cookie-tok')
  const bearerOnly = { headers: { authorization: 'Bearer bearer-tok' } }
  assert.equal(__test.extractCookieToken(bearerOnly), null)
  assert.equal(__test.extractCookieToken({ headers: {} }), null)
})

test('authenticate is cookie-only: valid cookie passes, Bearer alone is 401', () => {
  const token = __test.createSessionToken(identity)
  const expired = __test.createSessionToken(identity, { expiresInSeconds: -10 })

  // Cookie valide (avec ou sans Bearer parasite ignoré) : accepté.
  for (const headers of [
    { cookie: `pronoteplus_session=${token}` },
    { authorization: `Bearer ${expired}`, cookie: `pronoteplus_session=${token}` },
  ]) {
    const req = { headers }
    const res = mockRes()
    let nextCalled = false
    __test.authenticate(req, res, () => { nextCalled = true })
    assert.equal(nextCalled, true)
    assert.equal(req.user.username, identity.username)
    assert.equal(req.user.deviceUUID, __test.deriveDeviceUUID(identity.url, identity.username, identity.kind))
  }

  // C1 : Bearer seul, même avec un token parfaitement valide, = 401.
  // C'est le changement volontaire de l'audit : le token ne doit plus
  // jamais transiter par du JavaScript lisible.
  const bearerOnlyRes = mockRes()
  __test.authenticate(
    { headers: { authorization: `Bearer ${token}` } },
    bearerOnlyRes,
    () => assert.fail('next must not be called for Bearer-only auth'),
  )
  assert.equal(bearerOnlyRes.statusCode, 401)

  // Cookie expiré + Bearer valide : toujours 401, pas de repli Bearer.
  const expiredCookieRes = mockRes()
  __test.authenticate(
    { headers: { authorization: `Bearer ${token}`, cookie: `pronoteplus_session=${expired}` } },
    expiredCookieRes,
    () => assert.fail('next must not be called'),
  )
  assert.equal(expiredCookieRes.statusCode, 401)

  const noTokenRes = mockRes()
  __test.authenticate({ headers: {} }, noTokenRes, () => assert.fail('next must not be called'))
  assert.equal(noTokenRes.statusCode, 401)
  assert.match(noTokenRes.body.error, /session manquante/i)

  const garbageRes = mockRes()
  __test.authenticate({ headers: { cookie: 'pronoteplus_session=garbage' } }, garbageRes, () => assert.fail('next must not be called'))
  assert.equal(garbageRes.statusCode, 401)
})

test('logout clears the session cookie and stays idempotent', async () => {
  const token = __test.createSessionToken(identity)
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: `pronoteplus_session=${token}` },
    })
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { ok: true })
    const setCookie = res.headers.getSetCookie().join('; ')
    assert.match(setCookie, /pronoteplus_session=;/)
    assert.match(setCookie, /Path=\/api/)
    assert.match(setCookie, /HttpOnly/)
    assert.match(setCookie, /SameSite=Lax/)
    assert.match(setCookie, /Expires=Thu, 01 Jan 1970|Max-Age=0/)

    // Sans token (ou expiré) : même résultat, cookie effacé quand même.
    const anonymous = await fetch(`${baseUrl}/api/auth/logout`, { method: 'POST' })
    assert.equal(anonymous.status, 200)
    assert.match(anonymous.headers.getSetCookie().join('; '), /pronoteplus_session=;/)
  })
})

test('protected endpoint without cookie returns 401 before any Pawnote call', async () => {
  const token = __test.createSessionToken(identity)
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/user`)
    assert.equal(res.status, 401)
    assert.match((await res.json()).error, /session manquante/i)
    // I5 : réponses API jamais mises en cache.
    assert.equal(res.headers.get('cache-control'), 'no-store')

    // C1 de bout en bout : Bearer valide sans cookie = 401.
    const bearerOnly = await fetch(`${baseUrl}/api/user`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    assert.equal(bearerOnly.status, 401)
    assert.equal(bearerOnly.headers.get('cache-control'), 'no-store')
  })
})
