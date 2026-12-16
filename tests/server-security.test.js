import assert from 'node:assert/strict'
import { once } from 'node:events'
import http from 'node:http'
import test from 'node:test'

process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'test-jwt-secret-abcdefghijklmnopqrstuvwxyz'
process.env.ENCRYPTION_KEY = 'test-encryption-key-abcdefghijklmnopqrstuvwxyz'

const { default: app, __test } = await import('../server/index.js')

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

test('health endpoint returns status metadata', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/health`)
    const body = await res.json()

    assert.equal(res.status, 200)
    assert.equal(body.status, 'ok')
    assert.equal(body.version, '0.3.2')
    // I5 : Cache-Control: no-store sur toutes les réponses /api/*.
    assert.equal(res.headers.get('cache-control'), 'no-store')
  })
})

test('login rejects local/private Pronote URLs before contacting Pawnote', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'http://127.0.0.1:1',
        username: 'demo',
        password: 'demo',
        kind: 'student',
      }),
    })
    const body = await res.json()

    assert.equal(res.status, 400)
    assert.match(body.error, /ne ressemble pas à une adresse Pronote directe/)
    assert.equal(res.headers.get('cache-control'), 'no-store')
  })
})

test('server encrypts stored Pronote passwords with AES-GCM payloads', () => {
  const secret = 'not-a-real-pronote-password'
  const encrypted = __test.encryptSecret(secret)

  assert.notEqual(encrypted.data, secret)
  assert.notEqual(JSON.stringify(encrypted), secret)
  assert.equal(__test.decryptSecret(encrypted), secret)
})

test('stateless token carries encrypted credentials, never plaintext', () => {
  const token = __test.createSessionToken({
    url: 'https://demo.index-education.net/pronote',
    username: 'demo-user',
    password: 'demo-password',
    kind: 'student',
  })

  // Le payload JWT est lisible par quiconque détient le token : aucun
  // identifiant, mot de passe ou URL ne doit y apparaître en clair.
  const payloadJson = Buffer.from(token.split('.')[1], 'base64url').toString('utf8')
  assert.ok(!payloadJson.includes('demo-password'))
  assert.ok(!payloadJson.includes('demo-user'))
  assert.ok(!payloadJson.includes('demo.index-education.net'))

  const decoded = __test.decodeSessionToken(token)
  assert.equal(decoded.username, 'demo-user')
  assert.equal(decoded.password, 'demo-password')
  assert.equal(decoded.kind, 'student')
})

// --- C2 : allowlist URL Pronote, sans aucun appel réseau réel ---
// Le resolver DNS est injecté : les cas rejetés par l'allowlist ne
// doivent même pas déclencher de résolution.
function fakeLookup(addresses) {
  const calls = []
  const fn = async (hostname) => {
    calls.push(hostname)
    return addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }))
  }
  fn.calls = calls
  return fn
}

test('Pronote URL allowlist accepts legitimate direct hosts (fake DNS)', async () => {
  const lookupFn = fakeLookup(['203.0.113.10'])
  for (const url of [
    'https://demo.index-education.net/pronote',
    'https://monlycee.index-education.net/pronote/eleve.html',
    'https://demo.index-education.net:443/pronote',
    'https://lycee.pronote.toutemonannee.com/pronote',
  ]) {
    assert.equal(await __test.validatePronoteUrl(url, lookupFn), true, url)
  }
  assert.ok(lookupFn.calls.length > 0)
})

test('Pronote URL allowlist rejects attacker, IP literal, non-standard port (no DNS)', async () => {
  const lookupFn = fakeLookup(['203.0.113.10'])
  for (const url of [
    'https://evil.example.com/pronote',
    'https://demo.index-education.net.evil.example.com/pronote',
    'https://evilindex-education.net/pronote',
    'https://ent.example.fr/pronote',
    'https://127.0.0.1/pronote',
    'https://8.8.8.8/pronote',
    'https://[::1]/pronote',
    'https://[2001:db8::1]/pronote',
    'https://demo.index-education.net:8443/pronote',
    'http://demo.index-education.net/pronote',
    'https://user:pass@demo.index-education.net/pronote',
    'https://localhost/pronote',
  ]) {
    assert.equal(await __test.validatePronoteUrl(url, lookupFn), false, url)
  }
  // Aucune résolution DNS pour des hôtes déjà rejetés par l'allowlist.
  assert.deepEqual(lookupFn.calls, [])
})

test('Pronote URL validation still rejects private DNS answers (defense in depth)', async () => {
  const url = 'https://demo.index-education.net/pronote'
  assert.equal(await __test.validatePronoteUrl(url, fakeLookup(['10.0.0.5'])), false)
  assert.equal(await __test.validatePronoteUrl(url, fakeLookup(['203.0.113.10', '192.168.1.1'])), false)
  assert.equal(await __test.validatePronoteUrl(url, fakeLookup(['::1'])), false)
  assert.equal(await __test.validatePronoteUrl(url, fakeLookup(['::ffff:127.0.0.1'])), false)
  assert.equal(await __test.validatePronoteUrl(url, fakeLookup([])), false)
  assert.equal(await __test.validatePronoteUrl(url, async () => { throw new Error('ENOTFOUND') }), false)
})

test('login rejects attacker Pronote URL with a clear French message', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://evil.example.com/pronote',
        username: 'demo',
        password: 'demo',
        kind: 'student',
      }),
    })
    assert.equal(res.status, 400)
    const body = await res.json()
    assert.match(body.error, /ne ressemble pas à une adresse Pronote directe/)
    assert.match(body.error, /index-education\.net/)
  })
})

test('kind validation is a closed set (prototype keys rejected before network)', async () => {
  assert.deepEqual([...__test.ALLOWED_KINDS].sort(), ['parent', 'student', 'teacher'])
  await withServer(async (baseUrl) => {
    for (const kind of ['constructor', '__proto__', 'toString', 'admin']) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: 'https://demo.index-education.net/pronote',
          username: 'demo',
          password: 'demo',
          kind,
        }),
      })
      assert.equal(res.status, 400, kind)
      assert.match((await res.json()).error, /Type de compte invalide/)
    }
  })
  // Un token forgé/ancien avec un kind hors Set est rejeté au décodage.
  const forgedKind = __test.createSessionToken({
    url: 'https://demo.index-education.net/pronote',
    username: 'demo-user',
    password: 'demo-password',
    kind: 'constructor',
  })
  assert.throws(() => __test.decodeSessionToken(forgedKind))
  // Idem pour un token émis avant l'allowlist vers un hôte non autorisé.
  const oldHostToken = __test.createSessionToken({
    url: 'https://evil.example.com/pronote',
    username: 'demo-user',
    password: 'demo-password',
    kind: 'student',
  })
  assert.throws(() => __test.decodeSessionToken(oldHostToken))
})

test('Origin check blocks cross-site mutations, allows same-origin and no-Origin', async () => {
  const fakeReq = (origin) => ({
    headers: origin ? { origin } : {},
    protocol: 'https',
    get: () => 'pronote-plus.example',
  })
  assert.equal(__test.isAllowedMutationOrigin(fakeReq('https://pronote-plus.example')), true)
  assert.equal(__test.isAllowedMutationOrigin(fakeReq(undefined)), true)
  assert.equal(__test.isAllowedMutationOrigin(fakeReq('https://evil.example')), false)
  assert.equal(__test.isAllowedMutationOrigin(fakeReq('https://sub.pronote-plus.example')), false)

  await withServer(async (baseUrl) => {
    const crossSite = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Origin: 'https://evil.example' },
    })
    assert.equal(crossSite.status, 403)
    assert.equal(crossSite.headers.get('cache-control'), 'no-store')

    const sameOrigin = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Origin: baseUrl },
    })
    assert.equal(sameOrigin.status, 200)
  })
})

test('CSP directives: no unsafe-inline scripts, scoped images', () => {
  assert.deepEqual(__test.CSP_DIRECTIVES['script-src'], ["'self'"])
  const imgSrc = __test.CSP_DIRECTIVES['img-src']
  assert.ok(!imgSrc.includes('https:'), 'img-src must not allow any https host')
  assert.ok(imgSrc.includes("'self'"))
  assert.ok(imgSrc.includes('data:'))
})

test('login response never carries the token in JSON (source guard)', async () => {
  // Le login complet exige Pawnote : garde de régression sur la source,
  // en complément du test Bearer-seul = 401 de bout en bout.
  const { readFile } = await import('node:fs/promises')
  const source = await readFile(new URL('../server/index.js', import.meta.url), 'utf8')
  assert.ok(!/res\.json\(\{\s*token[,:]/.test(source), 'login must not return token in JSON')
  assert.match(source, /setSessionCookie\(res, token\)/)
})
