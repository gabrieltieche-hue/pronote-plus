import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import * as pronote from 'pawnote';
import rateLimit from 'express-rate-limit';
import { lookup } from 'dns/promises';
import { isIP } from 'net';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;
const NODE_ENV = process.env.NODE_ENV || 'development';
function resolveSecret(envVar, isProduction, label) {
  const value = process.env[envVar];
  if (value && value.length >= 32) return value;
  if (isProduction) {
    throw new Error(`${envVar} is required in production (min 32 chars)`);
  }
  const generated = crypto.randomBytes(48).toString('hex');
  console.warn(`[${label}] ${envVar} not set — generated a random ephemeral key. Sessions will not survive a restart.`);
  return generated;
}
const JWT_SECRET = resolveSecret('JWT_SECRET', NODE_ENV === 'production', 'jwt');
const ENCRYPTION_KEY = resolveSecret('ENCRYPTION_KEY', NODE_ENV === 'production', 'encryption');
if (NODE_ENV === 'production' && JWT_SECRET === ENCRYPTION_KEY) {
  throw new Error('JWT_SECRET and ENCRYPTION_KEY must be different in production');
}
const AES_KEY = crypto.createHash('sha256').update(ENCRYPTION_KEY).digest();

// Sessions STATELESS : le JWT remis à l'élève contient ses identifiants
// Pronote chiffrés AES-256-GCM (voir createSessionToken). Aucun état
// d'authentification n'est conservé côté serveur : un redémarrage, un
// spin-down (Render Free) ou plusieurs instances ne déconnectent personne,
// tant que JWT_SECRET et ENCRYPTION_KEY restent les mêmes.
// Limite assumée et documentée : sans état serveur, la révocation d'un
// token avant son expiration est IMPOSSIBLE. Le logout efface le cookie
// côté client et purge les caches mémoire, mais une copie de la valeur
// du cookie, si elle a été exfiltrée, reste valide jusqu'à expiration
// (le cookie est HttpOnly et le token n'est jamais renvoyé en JSON ni
// accepté en Bearer : il n'est plus lisible depuis JavaScript).
// D'où un TOKEN_TTL borné (7 j par défaut dans le code, 24 h sur
// Render pour le test avec de vrais élèves, 30 j maximum).
function parseTokenTtlSeconds(value) {
  const multipliers = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 };
  let seconds = null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    seconds = value;
  } else if (typeof value === 'string') {
    const match = value.trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(s|m|h|d|w)?$/);
    // Un nombre sans unité vaut des secondes (jamais des millisecondes).
    if (match) seconds = Number(match[1]) * (multipliers[match[2]] || 1);
  }
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0 || seconds > 30 * 86400) {
    throw new Error('TOKEN_TTL invalide : utiliser par ex. 12h, 7d (30d maximum)');
  }
  return Math.floor(seconds);
}
const TOKEN_TTL = process.env.TOKEN_TTL || '7d';
const TOKEN_TTL_SECONDS = parseTokenTtlSeconds(TOKEN_TTL);
const SESSION_COOKIE_NAME = 'pronoteplus_session';

// Journalisation sûre : ne jamais logger identifiants, mot de passe, token
// ni message d'erreur brut (Pawnote pourrait y recopier des données de la
// requête). On ne garde que la classe d'erreur et un éventuel code réseau.
function logServerError(label, err) {
  const name = err?.constructor?.name || 'Error';
  const code = typeof err?.code === 'string' ? ` (${err.code})` : '';
  console.error(`[${label}] ${name}${code}`);
}

app.disable('x-powered-by');
app.set('trust proxy', 1);

// CSP production. script-src sans 'unsafe-inline' : les scripts de
// démarrage (thème, splash) vivent dans public/boot.js, même origine.
// img-src : 'self' + data: + blob: (aperçu ShareCard généré par canvas,
// URL créée par notre propre script) + miniatures de pièces jointes
// Pronote, scopées aux seuls hôtes Pronote autorisés (FileList affiche
// une miniature distante pour les pièces jointes image ; le lien reste
// le chemin principal). Aucune image d'un hôte arbitraire n'est permise.
// style-src garde 'unsafe-inline' : styles inline React + <style> du
// splash dans index.html (risque bien moindre que script-src, à fermer
// plus tard si les styles inline disparaissent).
const CSP_DIRECTIVES = {
  'default-src': ["'self'"],
  'connect-src': ["'self'"],
  'img-src': [
    "'self'",
    'data:',
    'blob:',
    'https://*.index-education.net',
    'https://*.pronote.toutemonannee.com',
  ],
  'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
  'script-src': ["'self'"],
  'frame-ancestors': ["'none'"],
};

app.use(helmet({
  contentSecurityPolicy: NODE_ENV === 'production' ? {
    useDefaults: true,
    directives: CSP_DIRECTIVES,
  } : false,
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

app.use(compression());
// morgan ne journalise ni le corps des requêtes ni les cookies :
// uniquement méthode, URL, statut, referrer, user-agent.
// Ne jamais passer de token en query string (il finirait dans ces logs).
app.use(morgan(NODE_ENV === 'production' ? 'combined' : 'dev', {
  skip: (req) => req.path === '/api/health',
}));

const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map(s => s.trim()).filter(Boolean)
  : null;

if (NODE_ENV === 'production' && !allowedOrigins) {
  console.warn('[cors] CORS_ORIGIN not set in production — only same-origin requests will be allowed.');
}

// Seul "true" active les credentials CORS (un frontend cross-origin qui
// veut envoyer le cookie de session) ; "false"/vide = désactivé.
const corsCredentials = process.env.CORS_CREDENTIALS === 'true';

if (allowedOrigins?.includes('*') && corsCredentials) {
  throw new Error('CORS_ORIGIN=* cannot be combined with CORS_CREDENTIALS');
}

// I5 : aucune réponse API ne doit être mise en cache (données élèves,
// réponses d'authentification). Posé avant CORS et les routes pour
// couvrir aussi les erreurs 401/403/404 de l'API.
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// I2 : contrôle Origin sur les mutations /api (défense CSRF en plus de
// SameSite=Lax, qui ne protège pas contre un sous-domaine compromis).
// Appliqué à toutes les mutations, pas seulement celles déjà
// authentifiées par cookie : le login et le logout sont aussi couverts
// (login/logout CSRF). Sans en-tête Origin (client non-navigateur),
// on laisse passer : l'authentification par cookie reste exigée par
// les routes protégées. Un Origin présent doit être celui du serveur
// ou figurer exactement dans CORS_ORIGIN ; '*' ne vaut autorisation
// qu'hors production (jamais pour une mutation authentifiée par
// cookie en production). Hors production, les origines loopback sont
// tolérées pour le dev Vite (proxy 5173 -> 3001, Origin conservé).
const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isAllowedMutationOrigin(req) {
  const origin = req.headers?.origin;
  if (!origin) return true;
  const sameOrigin = `${req.protocol}://${req.get('host')}`;
  if (origin === sameOrigin) return true;
  if (allowedOrigins?.includes(origin)) return true;
  if (NODE_ENV !== 'production') {
    if (allowedOrigins?.includes('*')) return true;
    try {
      const { hostname } = new URL(origin);
      if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') return true;
    } catch {
      return false;
    }
  }
  return false;
}

app.use('/api', (req, res, next) => {
  if (MUTATION_METHODS.has(req.method) && !isAllowedMutationOrigin(req)) {
    return res.status(403).json({ error: 'Origine non autorisée' });
  }
  return next();
});

app.use((req, res, next) => {
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      const sameOrigin = `${req.protocol}://${req.get('host')}`;
      if (origin === sameOrigin) return cb(null, true);
      if (!allowedOrigins || allowedOrigins.length === 0) {
        if (NODE_ENV !== 'production') return cb(null, true);
        return cb(new Error('CORS not allowed'));
      }
      if (allowedOrigins.includes('*') && NODE_ENV !== 'production') return cb(null, true);
      if (allowedOrigins.includes(origin)) return cb(null, true);
      return cb(new Error('CORS not allowed'));
    },
    credentials: corsCredentials,
  })(req, res, next);
});

app.use(express.json({ limit: '1mb' }));

const clientDistPath = join(__dirname, '..', 'dist');
app.use(express.static(clientDistPath, { maxAge: '1h', index: false }));

const kindMap = {
  student: pronote.AccountKind.STUDENT,
  parent: pronote.AccountKind.PARENT,
  teacher: pronote.AccountKind.TEACHER,
};

// Validation fermée du type de compte : un Set explicite, jamais
// kindMap[kind] seul (kind='constructor' ou '__proto__' résoudrait via
// le prototype d'Object et passerait un test de vérité naïf).
const ALLOWED_KINDS = new Set(['student', 'parent', 'teacher']);

function toDateString(d) {
  if (!d) return null;
  try {
    if (d instanceof Date) return d.toISOString().split('T')[0];
    return String(d);
  } catch {
    return null;
  }
}

function isPrivateAddress(address) {
  if (!address) return true;
  address = String(address).toLowerCase();
  // IPv6 : non spécifiée, loopback, unique-local, link-local, multicast.
  if (address === '::' || address === '::1' || address === '0:0:0:0:0:0:0:1') return true;
  if (/^f[cd]/.test(address) || address.startsWith('fe8') || address.startsWith('fe9')
    || address.startsWith('fea') || address.startsWith('feb')
    || address.startsWith('ff')) return true;
  // IPv4-mapped IPv6, formes décimale (::ffff:127.0.0.1) et hexadécimale
  // (::ffff:7f00:1) : on retombe sur le contrôle IPv4.
  if (address.startsWith('::ffff:')) {
    const rest = address.slice(7);
    if (rest.includes(':')) {
      const groups = rest.split(':');
      if (groups.length !== 2) return true;
      const hi = parseInt(groups[0], 16);
      const lo = parseInt(groups[1], 16);
      if (!Number.isInteger(hi) || !Number.isInteger(lo)) return true;
      address = `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
    } else {
      address = rest;
    }
  }
  const parts = address.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    // Adresse non-IPv4 non reconnue ci-dessus : ne pas la déclarer
    // privée à tort (ex. IPv6 publique), l'allowlist de domaine reste
    // la barrière principale.
    return false;
  }
  const [a, b] = parts;
  return a === 10
    || a === 127
    || a === 0
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 192 && b === 0)
    || (a === 198 && (b === 18 || b === 19))
    || (a === 100 && b >= 64 && b <= 127)
    || a >= 240;
}

// C2 — Allowlist stricte des URL Pronote. Le serveur ne contacte QUE
// des hôtes Pronote directs connus (ceux documentés dans UrlHelp et le
// formulaire de connexion) : pas d'ENT, pas d'IP littérale, pas de
// port exotique. Sans cela, l'URL fournie par l'élève faisait du
// serveur un proxy SSRF vers n'importe quel hôte HTTPS public (et le
// mot de passe Pronote partait vers l'hôte choisi par l'attaquant).
const ALLOWED_PRONOTE_SUFFIXES = ['index-education.net', 'pronote.toutemonannee.com'];

// Partie synchrone (sans DNS) de la validation, réutilisée pour
// revalider l'URL contenue dans un token de session déjà émis : un
// token émis avant l'allowlist vers un hôte non autorisé est rejeté
// dès maintenant, pas à son expiration.
function isAllowedPronoteUrl(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 256) return false;
  let u;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  if (!u.hostname || u.username || u.password) return false;
  // Port 443 uniquement. new URL normalise un :443 explicite en port
  // vide pour https ; tout port encore présent est donc non standard.
  if (u.port !== '' && u.port !== '443') return false;
  // Point final FQDN toléré pour la comparaison de suffixe.
  const hostname = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.localhost')) return false;
  // Aucune IP littérale, v4 ou v6 (hostname v6 arrive entre crochets).
  const bareHost = hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname;
  if (isIP(bareHost)) return false;
  return ALLOWED_PRONOTE_SUFFIXES.some(
    (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`),
  );
}

async function validatePronoteUrl(value, lookupFn = lookup) {
  if (!isAllowedPronoteUrl(value)) return false;
  try {
    const { hostname } = new URL(value);
    const records = await lookupFn(hostname.replace(/\.$/, ''), { all: true, verbatim: true });
    if (!records.length) return false;
    // Défense en profondeur : même sous un suffixe autorisé, un
    // enregistrement DNS pointant vers une adresse privée/interne est
    // refusé. Limite connue : Pawnote re-résout le nom au moment de la
    // connexion (TOCTOU / DNS rebinding théorique) ; l'allowlist borne
    // ce risque aux zones DNS officielles Pronote.
    return records.every((record) => !isPrivateAddress(record.address));
  } catch {
    return false;
  }
}

function boundedDateRange(req, fallbackDays, maxDays) {
  const from = req.query.from ? new Date(String(req.query.from)) : new Date();
  const to = req.query.to ? new Date(String(req.query.to)) : new Date(from.getTime() + fallbackDays * 24 * 60 * 60 * 1000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to < from) {
    return { error: 'Paramètres de dates invalides' };
  }
  const days = (to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000);
  if (days > maxDays) {
    return { error: `Période trop large (${maxDays} jours maximum)` };
  }
  return { from, to };
}

function normalizeFileUrl(value) {
  if (!value || typeof value !== 'string') return null;
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.href;
  } catch {
    return null;
  }
}

function normalizeFile(file, fallbackName = 'Fichier') {
  if (!file) return null;
  return {
    id: file.id || null,
    name: file.name || file.filename || fallbackName,
    url: normalizeFileUrl(file.url || file.href || file.downloadUrl),
    mime: file.mime || file.type || file.contentType || null,
    size: typeof file.size === 'number' ? file.size : null,
    kind: file.kind || null,
  };
}

function encryptSecret(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', AES_KEY, iv);
  const encrypted = Buffer.concat([
    cipher.update(String(value || ''), 'utf8'),
    cipher.final(),
  ]);
  return {
    iv: iv.toString('base64url'),
    tag: cipher.getAuthTag().toString('base64url'),
    data: encrypted.toString('base64url'),
  };
}

function decryptSecret(payload) {
  if (!payload?.iv || !payload?.tag || !payload?.data) {
    throw new Error('Invalid encrypted secret payload');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', AES_KEY, Buffer.from(payload.iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(payload.tag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(payload.data, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

// DEVICE_UUID unique par élève : dérivé de façon stable par HMAC-SHA256
// (clé serveur ENCRYPTION_KEY) depuis (url, username, kind), formaté en
// UUID v4-like. Même élève = même UUID à chaque connexion (comportement
// d'un vrai appareil), élèves différents = UUID différents. Aucun UUID
// global partagé. Changer ENCRYPTION_KEY change tous les UUID (et
// invalide tous les tokens : rotation = déconnexion générale assumée).
function deriveDeviceUUID(url, username, kind) {
  let normalizedUrl = String(url || '').trim();
  try {
    const parsed = new URL(normalizedUrl);
    normalizedUrl = `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    // URL déjà validée au login ; on garde la forme brute en secours.
  }
  const material = [
    'pronote-plus:device-uuid:v1',
    normalizedUrl,
    String(username || '').trim(),
    String(kind || ''),
  ].join('\0');
  const digest = crypto.createHmac('sha256', ENCRYPTION_KEY).update(material, 'utf8').digest();
  const bytes = Buffer.from(digest.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variante RFC 4122
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

// Identifiant opaque pour le claim `sub` du JWT (visible en clair dans le
// token) et le rate-limit : jamais l'URL ni l'identifiant de l'élève.
function deriveSubject(url, username, kind) {
  const material = ['pronote-plus:sub:v1', url, username, kind].join('\0');
  return crypto.createHmac('sha256', ENCRYPTION_KEY).update(material, 'utf8').digest('base64url').slice(0, 32);
}

// Émet le token stateless : { sub, enc, iat, exp } où `enc` est le blob
// AES-256-GCM de { url, username, password, kind, deviceUUID }. Sans
// ENCRYPTION_KEY, le blob est illisible ; sans JWT_SECRET, impossible de
// forger un token. Révocation avant expiration : impossible par design
// (voir commentaire TOKEN_TTL) — ne pas prétendre le contraire.
function createSessionToken({ url, username, password, kind, deviceUUID }, options = {}) {
  const resolvedDeviceUUID = deviceUUID || deriveDeviceUUID(url, username, kind);
  const enc = encryptSecret(JSON.stringify({
    url,
    username,
    password,
    kind,
    deviceUUID: resolvedDeviceUUID,
  }));
  return jwt.sign(
    { sub: deriveSubject(url, username, kind), enc },
    JWT_SECRET,
    { algorithm: 'HS256', expiresIn: options.expiresInSeconds ?? TOKEN_TTL_SECONDS },
  );
}

// Vérifie signature + expiration, déchiffre le blob et revalide chaque
// champ avant usage. Lève une erreur si quoi que ce soit cloche.
function decodeSessionToken(token) {
  const payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  if (!payload?.enc || typeof payload.sub !== 'string' || !payload.sub) {
    throw new Error('Invalid session token payload');
  }
  const parsed = JSON.parse(decryptSecret(payload.enc));
  const { url, username, password, kind, deviceUUID } = parsed || {};
  if (typeof url !== 'string' || url.length < 8 || url.length > 256
    || typeof username !== 'string' || username.length < 1 || username.length > 128
    || typeof password !== 'string' || password.length < 1 || password.length > 256
    || !ALLOWED_KINDS.has(kind)
    || !isAllowedPronoteUrl(url)
    || typeof deviceUUID !== 'string'
    || deviceUUID !== deriveDeviceUUID(url, username, kind)) {
    throw new Error('Invalid session token contents');
  }
  return { url, username, password, kind, deviceUUID, sub: payload.sub };
}

function parseCookies(header) {
  const cookies = {};
  if (typeof header !== 'string') return cookies;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    const rawValue = part.slice(index + 1).trim();
    if (!name || !rawValue) continue;
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

// C1 — Cookie-only : le token de session n'est accepté QUE dans le
// cookie HttpOnly pronoteplus_session. L'en-tête Authorization Bearer
// est refusé (un Bearer seul donne 401) : le token ne transite plus
// jamais par du JavaScript lisible (ni JSON de login, ni localStorage),
// donc une XSS ne peut plus l'exfiltrer pour le rejouer ailleurs.
function extractCookieToken(req) {
  const cookieToken = parseCookies(req.headers?.cookie)[SESSION_COOKIE_NAME];
  if (!cookieToken || cookieToken.length > 8192) return null;
  return cookieToken;
}

function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/api',
    maxAge: TOKEN_TTL_SECONDS * 1000,
    secure: NODE_ENV === 'production',
  };
}

function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE_NAME, token, sessionCookieOptions());
}

function clearSessionCookie(res) {
  const { maxAge, ...options } = sessionCookieOptions();
  res.clearCookie(SESSION_COOKIE_NAME, options);
}

async function createSession(url, username, password, kind, deviceUUID) {
  if (!ALLOWED_KINDS.has(kind)) throw new Error('Invalid account kind');
  const session = pronote.createSessionHandle();
  await pronote.loginCredentials(session, {
    url,
    username,
    password,
    kind: kindMap[kind],
    deviceUUID: deviceUUID || deriveDeviceUUID(url, username, kind),
  });
  return session;
}

// Simple optimisation mémoire : handles Pawnote réutilisés 5 minutes.
// Sa perte (redémarrage, spin-down, autre instance) est transparente :
// getOrCreateSession recrée la session à la demande depuis le blob du
// token. Ce n'est PAS un état d'authentification.
const sessionCache = new Map();
const SESSION_TTL_MS = 5 * 60 * 1000;

const discussionsCache = new Map();
const DISC_CACHE_TTL_MS = 5 * 60 * 1000;

function getCachedSession(key) {
  const cached = sessionCache.get(key);
  if (!cached) return null;
  if (Date.now() - cached.lastUsed > SESSION_TTL_MS) {
    sessionCache.delete(key);
    return null;
  }
  return cached;
}

function setCachedSession(key, session) {
  sessionCache.set(key, { session, lastUsed: Date.now() });
  if (sessionCache.size > 500) {
    const now = Date.now();
    for (const [k, v] of sessionCache.entries()) {
      if (now - v.lastUsed > SESSION_TTL_MS) sessionCache.delete(k);
    }
  }
}

function invalidateSession(key) {
  sessionCache.delete(key);
}

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of sessionCache.entries()) {
    if (now - v.lastUsed > SESSION_TTL_MS) sessionCache.delete(k);
  }
}, 60 * 1000).unref?.();

// Clés de cache opaques (HMAC) : ni identifiant ni empreinte de mot de
// passe en clair dans les clés des Map en mémoire.
function cacheKey({ url, username, kind, password }) {
  const material = ['pronote-plus:session-cache:v1', url, username, kind, password].join('\0');
  return crypto.createHmac('sha256', ENCRYPTION_KEY).update(material, 'utf8').digest('base64url');
}

async function getOrCreateSession(_req, params) {
  const key = cacheKey(params);
  const cached = getCachedSession(key);
  if (cached) {
    cached.lastUsed = Date.now();
    return cached.session;
  }
  const session = await createSession(params.url, params.username, params.password, params.kind, params.deviceUUID);
  setCachedSession(key, session);
  return session;
}

function invalidateUserSession(req) {
  if (!req.user?.url || !req.user?.username) return;
  invalidateSession(cacheKey(req.user));
  discussionsCache.delete(discussionsCacheKey(req.user));
}

function discussionsCacheKey({ url, username, kind }) {
  const material = ['pronote-plus:discussions-cache:v1', url, username, kind || 'unknown'].join('\0');
  return crypto.createHmac('sha256', ENCRYPTION_KEY).update(material, 'utf8').digest('base64url');
}

function getUserDiscussionsCache(userKey) {
  const entry = discussionsCache.get(userKey);
  if (!entry) return null;
  if (Date.now() - entry.lastUsed > DISC_CACHE_TTL_MS) {
    discussionsCache.delete(userKey);
    return null;
  }
  return entry;
}

function setUserDiscussionsCache(userKey, map) {
  discussionsCache.set(userKey, { map, lastUsed: Date.now() });
  if (discussionsCache.size > 500) {
    const now = Date.now();
    for (const [k, v] of discussionsCache.entries()) {
      if (now - v.lastUsed > DISC_CACHE_TTL_MS) discussionsCache.delete(k);
    }
  }
}

function decodeHtmlEntities(text) {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&amp;/g, '&');
}

function stripHtml(html) {
  if (!html || typeof html !== 'string') return '';
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<\/div>/gi, '\n')
      .replace(/<\/li>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isSessionError(err) {
  const name = err?.constructor?.name || '';
  const message = String(err?.message || err || '');
  return name === 'BadCredentialsError'
    || name === 'SessionExpiredError'
    || name === 'AuthenticateError'
    || message.includes('BadCredentialsError')
    || message.includes('SessionExpiredError')
    || message.includes('AuthenticateError');
}

function isRateLimitedError(err) {
  const message = String(err?.message || err || '');
  return err?.constructor?.name === 'RateLimitedError'
    || message.includes('RateLimitedError')
    || message.includes('rate-limited')
    || message.includes('rate limited');
}

function isBadCredentialsError(err) {
  const name = err?.constructor?.name || '';
  const message = String(err?.message || err || '');
  const fullStr = String(err || '');
  return name === 'BadCredentialsError'
    || fullStr.includes('BadCredentialsError')
    || message.toLowerCase().includes('identifiants')
    || message.toLowerCase().includes('credentials')
    || message.toLowerCase().includes('resolve the challenge');
}

// Authentification stateless, cookie-only : à chaque requête, on
// vérifie le JWT du cookie HttpOnly et on déchiffre le blob
// d'identifiants. Aucune lecture d'état serveur : un redémarrage ne
// déconnecte personne. Un en-tête Bearer, même valide, est ignoré.
function authenticate(req, res, next) {
  const token = extractCookieToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Session manquante' });
  }
  try {
    req.user = decodeSessionToken(token);
    return next();
  } catch {
    return res.status(401).json({ error: 'Session invalide ou expirée' });
  }
}

// Variante tolérante pour le logout : identifie l'utilisateur si le
// cookie contient un token valide, sans bloquer l'effacement du
// cookie sinon.
function optionalAuthenticate(req) {
  const token = extractCookieToken(req);
  if (!token) return false;
  try {
    req.user = decodeSessionToken(token);
    return true;
  } catch {
    // Token invalide/expiré : le logout reste possible.
    return false;
  }
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de tentatives. Réessaie dans 15 minutes.' },
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de requêtes. Réessaie dans une minute.' },
  keyGenerator: (req) => req.user?.sub || req.ip,
});

app.post('/api/auth/login', loginLimiter, async (req, res) => {
  try {
    const { url, username, password, kind } = req.body || {};

    if (!url || !username || !password || !kind) {
      return res.status(400).json({ error: 'Champs requis manquants : url, username, password, kind' });
    }
    // Validations locales d'abord (aucun appel réseau) : type de compte
    // fermé, bornes des identifiants, puis allowlist URL + DNS.
    if (!ALLOWED_KINDS.has(kind)) {
      return res.status(400).json({ error: 'Type de compte invalide. Utilisez student, parent ou teacher' });
    }
    if (typeof username !== 'string' || username.length < 1 || username.length > 128) {
      return res.status(400).json({ error: 'Identifiant invalide' });
    }
    if (typeof password !== 'string' || password.length < 1 || password.length > 256) {
      return res.status(400).json({ error: 'Mot de passe invalide' });
    }
    if (!(await validatePronoteUrl(url))) {
      return res.status(400).json({
        error: "Cette adresse ne ressemble pas à une adresse Pronote directe. "
          + "Utilise l'adresse de ton établissement en https://…index-education.net/pronote "
          + "ou https://…pronote.toutemonannee.com (les adresses d'ENT ne sont pas acceptées ici).",
      });
    }

    const deviceUUID = deriveDeviceUUID(url, username, kind);
    const session = await getOrCreateSession(null, { url, username, password, kind, deviceUUID });
    const resource = session.userResource;

    const token = createSessionToken({ url, username, password, kind, deviceUUID });
    // Cookie HttpOnly uniquement : le token n'est JAMAIS renvoyé en
    // JSON, donc jamais lisible ni stockable par le JavaScript client.
    setSessionCookie(res, token);

    res.json({
      user: {
        name: resource.name,
        class: resource.className || null,
        establishment: resource.establishmentName,
        kind,
      },
    });
  } catch (err) {
    if (isBadCredentialsError(err)) {
      return res.status(401).json({ error: 'Identifiants incorrects' });
    }
    if (isRateLimitedError(err)) {
      return res.status(429).json({ error: 'Trop de tentatives auprès de Pronote. Réessaie dans quelques minutes.' });
    }
    const name = err?.constructor?.name || '';
    const message = String(err?.message || err || '');
    if (name === 'AuthenticateError' || message.includes('AuthenticateError')) {
      return res.status(401).json({ error: 'Authentification refusée par le serveur Pronote' });
    }
    if (name === 'AccessDeniedError' || message.includes('AccessDeniedError')) {
      return res.status(403).json({ error: 'Accès refusé' });
    }
    if (name === 'AccountDisabledError' || message.includes('AccountDisabledError')) {
      return res.status(403).json({ error: 'Compte désactivé' });
    }
    if (err.code === 'ENOTFOUND' || err.code === 'ECONNREFUSED' || err.code === 'ERR_NETWORK') {
      return res.status(502).json({ error: 'Impossible de contacter le serveur Pronote' });
    }
    if (err.code === 'ETIMEDOUT' || err.code === 'ECONNRESET') {
      return res.status(504).json({ error: 'Le serveur Pronote a mis trop de temps à répondre' });
    }
    logServerError('login', err);
    res.status(500).json({ error: 'Erreur interne du serveur' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  // Stateless : pas de révocation serveur possible avant l'expiration du
  // token. Le logout efface le cookie côté client et purge les caches
  // mémoire de cet utilisateur ; une copie exfiltrée de la valeur du
  // cookie resterait valide jusqu'à expiration (d'où TOKEN_TTL court).
  // Idempotent : fonctionne même avec un token déjà expiré.
  if (optionalAuthenticate(req)) invalidateUserSession(req);
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/periods', authenticate, apiLimiter, async (req, res) => {
  try {
    const { url, username, password, kind } = req.user;
    const session = await getOrCreateSession(req, { url, username, password, kind });
    const gradesTab = session.userResource.tabs.get(pronote.TabLocation.Grades);

    if (!gradesTab) {
      return res.status(404).json({ error: 'Notes non disponibles pour ce compte' });
    }

    const periods = gradesTab.periods.map((p) => ({
      id: String(p.id),
      name: p.name,
      start: toDateString(p.startDate),
      end: toDateString(p.endDate),
    }));

    res.json({
      periods,
      defaultPeriodId: gradesTab.defaultPeriod ? String(gradesTab.defaultPeriod.id) : (periods[0]?.id || null),
    });
  } catch (err) {
    if (isSessionError(err)) {
      invalidateUserSession(req);
      return res.status(401).json({ error: 'Session expirée, veuillez vous reconnecter' });
    }
    logServerError('periods', err);
    res.status(500).json({ error: 'Erreur lors de la récupération des périodes' });
  }
});

app.get('/api/grades', authenticate, apiLimiter, async (req, res) => {
  try {
    const { url, username, password, kind } = req.user;
    const session = await getOrCreateSession(req, { url, username, password, kind });
    const gradesTab = session.userResource.tabs.get(pronote.TabLocation.Grades);

    if (!gradesTab) {
      return res.status(404).json({ error: 'Notes non disponibles pour ce compte' });
    }

    const requestedPeriodId = req.query.periodId ? String(req.query.periodId) : null;

    const stripPrefix = (id) => {
      if (typeof id !== 'string') return String(id);
      return id.replace(/^\d+#/, '');
    };

    let period = null;
    if (requestedPeriodId) {
      period = gradesTab.periods.find((p) => String(p.id) === requestedPeriodId)
        || gradesTab.periods.find((p) => stripPrefix(p.id) === stripPrefix(requestedPeriodId))
        || gradesTab.periods.find((p) => stripPrefix(p.id) === requestedPeriodId)
        || gradesTab.periods.find((p) => String(p.id) === stripPrefix(requestedPeriodId));
    } else {
      period = gradesTab.defaultPeriod || gradesTab.periods[0];
    }

    if (!period) {
      console.warn('[grades] Period not found, falling back to default.');
      period = gradesTab.defaultPeriod || gradesTab.periods[0];
    }

    if (!period) {
      return res.status(404).json({ error: 'Aucune période disponible' });
    }

    const overview = await pronote.gradesOverview(session, period).catch(() => null);
    if (!overview) {
      return res.status(500).json({ error: 'Impossible de récupérer les notes depuis Pronote' });
    }

    let coefMap = {};
    try {
      const gradebookData = await pronote.gradebook(session, period);
      if (gradebookData?.subjects) {
        for (const subject of gradebookData.subjects) {
          if (subject?.subject?.name) {
            coefMap[subject.subject.name] = subject.coef ?? coefMap[subject.subject.name];
          }
        }
      }
    } catch (e) {
      try {
        const gradebookTab = session.userResource.tabs.get(pronote.TabLocation.Gradebook);
        if (gradebookTab) {
          const gbPeriod = gradebookTab.defaultPeriod || gradebookTab.periods?.[0];
          if (gbPeriod && (!requestedPeriodId || String(gbPeriod.id) !== String(period.id))) {
            const gbData = await pronote.gradebook(session, gbPeriod);
            if (gbData?.subjects) {
              for (const subject of gbData.subjects) {
                if (subject?.subject?.name) {
                  coefMap[subject.subject.name] = subject.coef ?? coefMap[subject.subject.name];
                }
              }
            }
          }
        }
      } catch {
        for (const g of (overview.grades || [])) {
          const s = g?.subject?.name;
          if (s && g.coefficient > 0 && coefMap[s] == null) {
            coefMap[s] = g.coefficient;
          }
        }
      }
    }

    const gradesBySubject = {};
    if (overview.grades) {
      for (const grade of overview.grades) {
        const subjectName = grade?.subject?.name;
        if (!subjectName) continue;
        if (!gradesBySubject[subjectName]) gradesBySubject[subjectName] = [];
        const val = grade.value && typeof grade.value.points === 'number' ? grade.value.points : null;
        const outOf = grade.outOf && typeof grade.outOf.points === 'number' ? grade.outOf.points : 20;
        const isValid = val !== null && Number.isFinite(val);
        if (!isValid && !grade.comment) continue;
        gradesBySubject[subjectName].push({
          value: isValid ? val : null,
          outOf,
          coefficient: grade.coefficient || 1,
          name: grade.comment || '',
          date: toDateString(grade.date),
          classAverage: grade.average?.points ?? null,
          max: grade.max?.points ?? null,
          min: grade.min?.points ?? null,
        });
      }
    }

    const overallAvg = overview.overallAverage?.points ?? null;
    const classAvg = overview.classAverage?.points ?? null;

    const subjects = (overview.subjectsAverages || []).map((sa) => {
      const subjectName = sa?.subject?.name;
      const grades = gradesBySubject[subjectName] || [];
      const rawCoeff = coefMap[subjectName];
      let coeff = rawCoeff != null ? rawCoeff : null;
      if (coeff == null && grades.length > 0) coeff = 1;
      return {
        name: subjectName,
        coefficient: coeff,
        studentAverage: sa.student?.points ?? sa.studentAverage?.points ?? sa.average?.points ?? null,
        classAverage: sa.class_average?.points ?? sa.classAverage?.points ?? null,
        maxAverage: sa.max?.points ?? null,
        minAverage: sa.min?.points ?? null,
        grades,
      };
    });

    res.json({
      overallAverage: overallAvg,
      classAverage: classAvg,
      period: {
        id: String(period.id),
        name: period.name,
        start: toDateString(period.startDate),
        end: toDateString(period.endDate),
      },
      subjects,
    });
  } catch (err) {
    if (isSessionError(err)) {
      invalidateUserSession(req);
      return res.status(401).json({ error: 'Session expirée, veuillez vous reconnecter' });
    }
    logServerError('grades', err);
    res.status(500).json({ error: 'Erreur lors de la récupération des notes' });
  }
});

app.get('/api/user', authenticate, apiLimiter, async (req, res) => {
  try {
    const { url, username, password, kind } = req.user;
    const session = await getOrCreateSession(req, { url, username, password, kind });
    const resource = session.userResource;

    res.json({
      name: resource.name,
      class: resource.className || null,
      establishment: resource.establishmentName,
      kind,
    });
  } catch (err) {
    if (isSessionError(err)) {
      invalidateUserSession(req);
      return res.status(401).json({ error: 'Session expirée, veuillez vous reconnecter' });
    }
    logServerError('user', err);
    res.status(500).json({ error: 'Erreur lors de la récupération des informations utilisateur' });
  }
});

app.get('/api/timetable', authenticate, apiLimiter, async (req, res) => {
  try {
    const { url, username, password, kind } = req.user;
    const session = await getOrCreateSession(req, { url, username, password, kind });

    const allowedTabs = session.user?.authorizations?.tabs || [];
    if (!allowedTabs.includes(pronote.TabLocation.Timetable)) {
      return res.status(404).json({ error: 'Emploi du temps non disponible pour ce compte' });
    }

    const range = boundedDateRange(req, 7, 31);
    if (range.error) return res.status(400).json({ error: range.error });
    const { from, to } = range;

    const data = await pronote.timetableFromIntervals(session, from, to).catch((e) => {
      logServerError('timetable', e);
      return null;
    });

    if (!data) {
      return res.json({ lessons: [], from: from.toISOString(), to: to.toISOString() });
    }

    try {
      pronote.parseTimetable(session, data, {
        withCanceledClasses: true,
        withPlannedClasses: true,
        withSuperposedCanceledClasses: true,
      });
    } catch (e) {
      logServerError('timetable-parse', e);
    }

    if (!Array.isArray(data.classes) || data.classes.length === 0) {
      return res.json({ lessons: [], from: from.toISOString(), to: to.toISOString() });
    }

    const lessons = data.classes.map((c) => {
      const isLesson = c.is === 'lesson';
      return {
        id: c.id,
        subject: isLesson ? (c.subject?.name || 'Cours') : (c.title || (c.is === 'detention' ? 'Retenue' : 'Activité')),
        teacher: c.teacherNames?.[0] || null,
        classroom: c.classrooms?.[0] || null,
        start: c.startDate instanceof Date ? c.startDate.toISOString() : null,
        end: c.endDate instanceof Date ? c.endDate.toISOString() : null,
        groupName: isLesson ? (c.groupNames?.[0] || null) : null,
        isCancelled: isLesson ? !!c.canceled : false,
        isDetention: c.is === 'detention',
        isExempted: isLesson ? !!c.exempted : false,
        isTest: isLesson ? !!c.test : false,
        kind: c.is,
        status: c.canceled ? 'cancelled' : (c.exempted ? 'exempted' : 'normal'),
      };
    }).filter((l) => l.start && l.end);

    res.json({ lessons, from: from.toISOString(), to: to.toISOString() });
  } catch (err) {
    if (isSessionError(err)) {
      invalidateUserSession(req);
      return res.status(401).json({ error: 'Session expirée, veuillez vous reconnecter' });
    }
    logServerError('timetable', err);
    res.status(500).json({ error: 'Erreur lors de la récupération de l\'emploi du temps' });
  }
});

app.get('/api/homeworks', authenticate, apiLimiter, async (req, res) => {
  try {
    const { url, username, password, kind } = req.user;
    const session = await getOrCreateSession(req, { url, username, password, kind });

    const allowedTabs = session.user?.authorizations?.tabs || [];
    if (!allowedTabs.includes(pronote.TabLocation.Assignments)) {
      return res.status(404).json({ error: 'Devoirs non disponibles pour ce compte' });
    }

    const range = boundedDateRange(req, 14, 120);
    if (range.error) return res.status(400).json({ error: range.error });
    const { from, to } = range;

    const assignments = await pronote.assignmentsFromIntervals(session, from, to).catch((e) => {
      logServerError('homeworks', e);
      return null;
    });

    if (!assignments || !Array.isArray(assignments)) {
      return res.json({ homeworks: [], from: from.toISOString(), to: to.toISOString() });
    }

    const homeworks = assignments.map((h) => ({
      id: h.id,
      subject: h.subject?.name || 'Inconnu',
      description: stripHtml(h.description || '').trim(),
      forDate: h.deadline instanceof Date ? h.deadline.toISOString() : (h.deadline || null),
      done: !!h.done,
      files: (h.attachments || []).map((a) => normalizeFile(a)).filter(Boolean),
    }));

    res.json({ homeworks, from: from.toISOString(), to: to.toISOString() });
  } catch (err) {
    if (isSessionError(err)) {
      invalidateUserSession(req);
      return res.status(401).json({ error: 'Session expirée, veuillez vous reconnecter' });
    }
    logServerError('homeworks', err);
    res.status(500).json({ error: 'Erreur lors de la récupération des devoirs' });
  }
});

app.put('/api/homeworks/:id/done', authenticate, apiLimiter, async (req, res) => {
  try {
    const { id } = req.params;
    const { done } = req.body;
    const { url, username, password, kind } = req.user;
    const session = await getOrCreateSession(req, { url, username, password, kind });

    if (typeof pronote.setAssignmentDone === 'function') {
      await pronote.setAssignmentDone(session, id, !!done);
      return res.json({ ok: true });
    }
    return res.json({ ok: true, persisted: false });
  } catch (err) {
    if (isSessionError(err)) {
      invalidateUserSession(req);
      return res.status(401).json({ error: 'Session expirée, veuillez vous reconnecter' });
    }
    logServerError('homework-done', err);
    res.status(500).json({ error: 'Erreur lors de la mise à jour du devoir' });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), version: '0.3.2' });
});

app.get('/api/vie-scolaire', authenticate, apiLimiter, async (req, res) => {
  try {
    const { url, username, password, kind } = req.user;
    const session = await getOrCreateSession(req, { url, username, password, kind });

    const allowedTabs = session.user?.authorizations?.tabs || [];

    const result = { absences: [], delays: [], punishments: [], observations: [] };

    if (allowedTabs.includes(pronote.TabLocation.Notebook)) {
      try {
        const periods = session.userResource.tabs.get(pronote.TabLocation.Notebook)?.periods;
        if (periods && periods.length > 0) {
          const defaultPeriod = session.userResource.tabs.get(pronote.TabLocation.Notebook).defaultPeriod || periods[0];
          const notebook = await pronote.notebook(session, defaultPeriod).catch((e) => {
            logServerError('vie-scolaire-notebook', e);
            return null;
          });
          if (notebook) {
            const absences = Array.isArray(notebook.absences) ? notebook.absences : [];
            const delays = Array.isArray(notebook.delays) ? notebook.delays : [];
            const punishments = Array.isArray(notebook.punishments) ? notebook.punishments : [];
            const observations = Array.isArray(notebook.observations) ? notebook.observations : [];
            const precautionary = Array.isArray(notebook.precautionaryMeasures) ? notebook.precautionaryMeasures : [];

            const normAbs = absences.map((a, i) => ({
              id: a.id || `abs-${i}`,
              startDate: a.startDate instanceof Date ? a.startDate.toISOString() : null,
              endDate: a.endDate instanceof Date ? a.endDate.toISOString() : null,
              justified: !!a.justified,
              opened: !!a.opened,
              daysMissed: typeof a.daysMissed === 'number' ? a.daysMissed : 0,
              hoursMissed: typeof a.hoursMissed === 'number' ? a.hoursMissed : 0,
              minutesMissed: typeof a.minutesMissed === 'number' ? a.minutesMissed : 0,
              reason: a.reason || null,
              isReasonUnknown: !!a.isReasonUnknown,
              shouldParentsJustify: !!a.shouldParentsJustify,
            }));
            const normDel = delays.map((d, i) => ({
              id: d.id || `del-${i}`,
              date: toDateString(d.date),
              minutes: typeof d.minutes === 'number' ? d.minutes : 0,
              justified: !!d.justified,
              justification: d.justification || null,
              reason: d.reason || null,
              isReasonUnknown: !!d.isReasonUnknown,
              shouldParentsJustify: !!d.shouldParentsJustify,
            }));
            const normPun = punishments.map((p, i) => ({
              id: p.id || `pun-${i}`,
              date: p.dateGiven instanceof Date ? toDateString(p.dateGiven) : null,
              title: p.title || 'Sanction',
              giver: p.giver || null,
              durationMinutes: typeof p.durationMinutes === 'number' ? p.durationMinutes : 0,
              circumstances: p.circumstances || null,
              workToDo: p.workToDo || null,
              reasons: Array.isArray(p.reasons) ? p.reasons : [],
              exclusion: !!p.exclusion,
              isDuringLesson: !!p.isDuringLesson,
            }));
            const normObs = observations.map((o, i) => ({
              id: o.id || `obs-${i}`,
              date: toDateString(o.date),
              name: o.name || null,
              kind: typeof o.kind === 'number' ? o.kind : null,
              subject: o.subject?.name || null,
              reason: o.reason || null,
              opened: !!o.opened,
              shouldParentsJustify: !!o.shouldParentsJustify,
            }));
            const normPrec = precautionary.map((p, i) => ({
              id: p.id || `prec-${i}`,
              title: p.title || null,
              comments: p.comments || null,
              reasons: Array.isArray(p.reasons) ? p.reasons : [],
              exclusion: !!p.exclusion,
              circumstances: p.circumstances || null,
              giver: p.giver || null,
              decisionMaker: p.decisionMaker || null,
              dateGiven: p.dateGiven instanceof Date ? toDateString(p.dateGiven) : null,
              startDate: p.startDate instanceof Date ? p.startDate.toISOString() : null,
              endDate: p.endDate instanceof Date ? p.endDate.toISOString() : null,
            }));

            result.absences = normAbs;
            result.delays = normDel;
            result.punishments = normPun;
            result.observations = normObs;
            result.precautionaryMeasures = normPrec;
          }
        }
      } catch (e) {
        logServerError('vie-scolaire', e);
      }
    }

    res.json(result);
  } catch (err) {
    if (isSessionError(err)) {
      invalidateUserSession(req);
      return res.status(401).json({ error: 'Session expirée, veuillez vous reconnecter' });
    }
    logServerError('vie-scolaire', err);
    res.status(500).json({ error: 'Erreur lors de la récupération de la vie scolaire' });
  }
});

app.get('/api/discussions', authenticate, apiLimiter, async (req, res) => {
  try {
    const { url, username, password, kind } = req.user;
    const session = await getOrCreateSession(req, { url, username, password, kind });
    const userKey = discussionsCacheKey({ url, username, kind });

    const allowedTabs = session.user?.authorizations?.tabs || [];
    if (!allowedTabs.includes(pronote.TabLocation.Discussions)) {
      return res.json([]);
    }
    if (session.user?.authorizations?.canReadDiscussions === false) {
      return res.json([]);
    }

    let cached = getUserDiscussionsCache(userKey);
    let discussionsByRef = cached?.map;

    if (!discussionsByRef) {
      const data = await pronote.discussions(session).catch((e) => {
        logServerError('discussions', e);
        return null;
      });
      if (!data || !Array.isArray(data.items)) {
        return res.json([]);
      }
      discussionsByRef = new Map();
      for (const item of data.items) {
        if (item && item.participantsMessageID) {
          discussionsByRef.set(String(item.participantsMessageID), item);
        }
      }
      setUserDiscussionsCache(userKey, discussionsByRef);
    } else {
      cached.lastUsed = Date.now();
    }

    const list = [];
    for (const [id, item] of discussionsByRef.entries()) {
      list.push({
        id,
        subject: item.subject || item.recipientName || null,
        participants: item.recipientName ? [{ id: null, name: item.recipientName }] : [],
        unread: Number(item.numberOfMessagesUnread || 0) > 0,
        preview: stripHtml(item.messages?.sents?.[item.messages.sents.length - 1]?.content || '').slice(0, 200),
        lastMessageDate: item.messages?.sents?.[item.messages.sents.length - 1]?.creationDate instanceof Date
          ? item.messages.sents[item.messages.sents.length - 1].creationDate.toISOString()
          : (item.date instanceof Date ? item.date.toISOString() : null),
        numberOfMessages: item.numberOfMessages || 0,
        closed: !!item.closed,
      });
    }
    list.sort((a, b) => {
      const da = a.lastMessageDate ? new Date(a.lastMessageDate).getTime() : 0;
      const db = b.lastMessageDate ? new Date(b.lastMessageDate).getTime() : 0;
      return db - da;
    });
    res.json(list);
  } catch (err) {
    if (isSessionError(err)) {
      invalidateUserSession(req);
      return res.status(401).json({ error: 'Session expirée, veuillez vous reconnecter' });
    }
    logServerError('discussions', err);
    res.status(500).json({ error: 'Erreur lors de la récupération des discussions' });
  }
});

app.get('/api/discussions/:id/messages', authenticate, apiLimiter, async (req, res) => {
  try {
    const { url, username, password, kind } = req.user;
    const session = await getOrCreateSession(req, { url, username, password, kind });
    const userKey = discussionsCacheKey({ url, username, kind });
    const discussionId = String(req.params.id);

    const cached = getUserDiscussionsCache(userKey);
    const discussion = cached?.map?.get(discussionId);
    if (!discussion) {
      return res.status(404).json({ error: 'Discussion introuvable (cache expirée, rafraîchis la liste)' });
    }

    let data;
    try {
      data = await pronote.discussionMessages(session, discussion, true);
    } catch (e) {
      logServerError('discussion-messages', e);
      return res.status(502).json({ error: 'Impossible de charger les messages' });
    }
    if (!data) return res.json({ messages: [], defaultReplyMessageID: null, canIncludeStudentsAndParents: false });

    const sents = Array.isArray(data.sents) ? data.sents : [];
    const norm = sents.map((m) => {
      const authorObj = m.author;
      const authorName = typeof authorObj === 'string' ? authorObj : (authorObj?.name || null);
      return {
        id: m.id,
        content: m.content || '',
        author: authorName || 'Inconnu',
        fromMe: !m.author,
        date: m.creationDate instanceof Date ? m.creationDate.toISOString() : (m.creationDate ? new Date(m.creationDate).toISOString() : null),
        files: Array.isArray(m.files) ? m.files.map((f) => normalizeFile(f, 'fichier')).filter(Boolean) : [],
      };
    });
    norm.sort((a, b) => {
      const da = a.date ? new Date(a.date).getTime() : 0;
      const db = b.date ? new Date(b.date).getTime() : 0;
      return da - db;
    });
    res.json({
      messages: norm,
      defaultReplyMessageID: data.defaultReplyMessageID || null,
      canIncludeStudentsAndParents: !!data.canIncludeStudentsAndParents,
      sendAction: data.sendAction ?? null,
    });
  } catch (err) {
    if (isSessionError(err)) {
      invalidateUserSession(req);
      return res.status(401).json({ error: 'Session expirée, veuillez vous reconnecter' });
    }
    logServerError('discussion-messages', err);
    res.status(500).json({ error: 'Erreur lors de la récupération des messages' });
  }
});

app.post('/api/discussions/:id/messages', authenticate, apiLimiter, async (req, res) => {
  try {
    const { url, username, password, kind } = req.user;
    const session = await getOrCreateSession(req, { url, username, password, kind });
    const userKey = discussionsCacheKey({ url, username, kind });
    const discussionId = String(req.params.id);
    const { content, replyTo } = req.body || {};
    if (!content || typeof content !== 'string' || content.trim().length === 0) {
      return res.status(400).json({ error: 'Message vide' });
    }
    if (content.length > 5000) {
      return res.status(400).json({ error: 'Message trop long (max 5000 caractères)' });
    }
    if (session.user?.authorizations?.canSendDiscussions === false) {
      return res.status(403).json({ error: 'Envoi non autorisé sur ce compte' });
    }

    const cached = getUserDiscussionsCache(userKey);
    const discussion = cached?.map?.get(discussionId);
    if (!discussion) {
      return res.status(404).json({ error: 'Discussion introuvable (cache expirée, rafraîchis la liste)' });
    }

    try {
      await pronote.discussionCreateDraft(session, discussion, content.trim(), replyTo || undefined);
    } catch (e) {
      logServerError('discussion-send', e);
      return res.status(502).json({ error: 'Envoi impossible' });
    }
    res.json({ ok: true });
  } catch (err) {
    if (isSessionError(err)) {
      invalidateUserSession(req);
      return res.status(401).json({ error: 'Session expirée, veuillez vous reconnecter' });
    }
    logServerError('discussion-send', err);
    res.status(500).json({ error: 'Erreur lors de l\'envoi du message' });
  }
});

app.post('/api/discussions/:id/read', authenticate, apiLimiter, async (req, res) => {
  try {
    const { url, username, password, kind } = req.user;
    const session = await getOrCreateSession(req, { url, username, password, kind });
    const userKey = discussionsCacheKey({ url, username, kind });
    const discussionId = String(req.params.id);

    const cached = getUserDiscussionsCache(userKey);
    const discussion = cached?.map?.get(discussionId);
    if (!discussion) {
      return res.json({ ok: true, warning: 'cache expired' });
    }
    try {
      await pronote.discussionRead(session, discussion);
    } catch (e) {
      logServerError('discussion-read', e);
    }
    res.json({ ok: true });
  } catch (err) {
    if (isSessionError(err)) {
      invalidateUserSession(req);
      return res.status(401).json({ error: 'Session expirée, veuillez vous reconnecter' });
    }
    res.status(500).json({ error: 'Erreur' });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint introuvable' });
});

app.get('*', (_req, res) => {
  res.sendFile(join(clientDistPath, 'index.html'));
});

app.use((err, _req, res, _next) => {
  if (err?.message === 'CORS not allowed') {
    return res.status(403).json({ error: 'Origine non autorisée' });
  }
  logServerError('unhandled', err);
  res.status(500).json({ error: 'Erreur interne du serveur' });
});

// Écoute uniquement en exécution directe (Render/local) : en serverless
// Vercel, api/index.js importe l'app sans ouvrir de port.
const isDirectRun = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (NODE_ENV !== 'test' && isDirectRun && !process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Pronote+ server v0.3.2 running on port ${PORT}`);
  });
}

export default app;

export const __test = NODE_ENV === 'test'
  ? {
      encryptSecret,
      decryptSecret,
      deriveDeviceUUID,
      createSessionToken,
      decodeSessionToken,
      parseCookies,
      extractCookieToken,
      validatePronoteUrl,
      isAllowedPronoteUrl,
      isPrivateAddress,
      isAllowedMutationOrigin,
      CSP_DIRECTIVES,
      ALLOWED_KINDS,
      sessionCookieOptions,
      setSessionCookie,
      clearSessionCookie,
      authenticate,
      parseTokenTtlSeconds,
      SESSION_COOKIE_NAME,
      TOKEN_TTL_SECONDS,
      sessionCache,
    }
  : undefined;
