import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

// Gardes de régression C1 côté client (pas d'infra DOM dans le repo) :
// le token réel ne doit plus jamais être lu, stocké ni envoyé par le
// JavaScript ; seul le cookie HttpOnly et le marqueur mémoire existent,
// plus le token démo fictif qui peut persister.

async function readSource(relativePath) {
  return readFile(new URL(`../${relativePath}`, import.meta.url), 'utf8')
}

test('api.js is cookie-only: no Authorization header, no localStorage token', async () => {
  const source = await readSource('src/services/api.js')
  assert.ok(!/headers\[['"]Authorization['"]\]|Authorization:/.test(source), 'api.js must not send an Authorization header')
  assert.ok(!source.includes('pronoteplus-token'), 'api.js must not read the legacy token key')
  assert.ok(!/localStorage\.(getItem|setItem|removeItem)/.test(source), 'api.js must not touch localStorage')
  assert.match(source, /credentials: 'include'/)
  assert.match(source, /export const COOKIE_SESSION = 'cookie-session'/)
  // La restauration de session ne déclenche pas la déconnexion globale.
  assert.match(source, /suppressUnauthorized/)
})

test('AppContext purges legacy real token, persists only the demo token', async () => {
  const source = await readSource('src/context/AppContext.jsx')
  assert.ok(
    !/localStorage\.setItem\(STORAGE_KEYS\.token, newToken\)/.test(source),
    'a real token must never be written to localStorage',
  )
  assert.match(source, /localStorage\.setItem\(STORAGE_KEYS\.token, DEMO_TOKEN\)/)
  assert.match(source, /localStorage\.removeItem\(STORAGE_KEYS\.token\)/)
  // Restauration via cookie au chargement, attente sur route protégée.
  assert.match(source, /fetchUser\(\{ suppressUnauthorized: true \}\)/)
  assert.match(source, /sessionRestoring/)
  assert.match(source, /needsRestore/)
})

test('Login stores only the in-memory session marker', async () => {
  const source = await readSource('src/pages/Login.jsx')
  assert.ok(!source.includes('data.token'), 'login response has no token anymore')
  assert.match(source, /setToken\(COOKIE_SESSION\)/)
})

test('index.html has no inline script (CSP script-src self)', async () => {
  const html = await readSource('index.html')
  const scriptTags = html.match(/<script\b[^>]*>/g) || []
  assert.ok(scriptTags.length > 0)
  for (const tag of scriptTags) {
    assert.match(tag, /\bsrc=/, `inline script forbidden by CSP: ${tag}`)
  }
  assert.match(html, /<script src="\/boot\.js"><\/script>/)
  const boot = await readSource('public/boot.js')
  assert.match(boot, /pronoteplus-theme/)
  assert.match(boot, /splash/)
})

test('render.yaml caps TOKEN_TTL at 24h for the real-student test', async () => {
  const yaml = await readSource('render.yaml')
  assert.match(yaml, /key: TOKEN_TTL\s*\n\s*value: 24h/)
})
