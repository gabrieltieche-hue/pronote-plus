import { isDemoToken, demoResponse } from './demo'

const API_URL = import.meta.env.VITE_API_URL || ''

// Marqueur mémoire d'une session réelle : le vrai token vit uniquement
// dans le cookie HttpOnly pronoteplus_session, illisible depuis
// JavaScript. Ce marqueur ne vaut rien côté serveur ; il sert juste à
// l'UI pour savoir qu'une session cookie est (censée être) active.
// Ne jamais le persister dans localStorage.
export const COOKIE_SESSION = 'cookie-session'

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
  }
}

let getTokenFn = () => null
let onUnauthorizedFn = () => {}

export function configureApi({ getToken, onUnauthorized } = {}) {
  if (getToken) getTokenFn = getToken
  if (onUnauthorized) onUnauthorizedFn = onUnauthorized
}

async function request(path, options = {}) {
  const { suppressUnauthorized = false, headers: optionHeaders, ...fetchOptions } = options
  const token = getTokenFn()
  // Mode démo : données fictives locales, aucun appel réseau. C'est le
  // seul « token » que le client connaît encore, et il est fictif.
  if (isDemoToken(token)) {
    await new Promise((r) => setTimeout(r, 120))
    return demoResponse(path, options)
  }
  // Session réelle : cookie HttpOnly uniquement (credentials: 'include'),
  // aucun en-tête Authorization, aucun token lu depuis localStorage.
  const headers = {
    'Content-Type': 'application/json',
    ...(optionHeaders || {}),
  }

  let res
  try {
    res = await fetch(`${API_URL}${path}`, { ...fetchOptions, credentials: 'include', headers })
  } catch (e) {
    throw new ApiError('Impossible de contacter le serveur. Vérifie ta connexion.', 0, null)
  }

  let data = null
  const contentType = res.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    try { data = await res.json() } catch { data = null }
  }

  if (!res.ok) {
    // suppressUnauthorized : restauration de session au chargement et
    // login (un 401 d'identifiants incorrects ne doit pas déclencher la
    // déconnexion globale / redirection).
    if (res.status === 401 && !suppressUnauthorized) {
      try { onUnauthorizedFn && onUnauthorizedFn() } catch {}
    }
    throw new ApiError(
      (data && data.error) || `Erreur ${res.status}`,
      res.status,
      data
    )
  }
  return data
}

function qs(params) {
  if (!params) return ''
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v == null) continue
    sp.set(k, v instanceof Date ? v.toISOString() : String(v))
  }
  const s = sp.toString()
  return s ? `?${s}` : ''
}

export const login = (url, username, password, kind = 'student') =>
  request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ url, username, password, kind }),
    suppressUnauthorized: true,
  })

// Le serveur efface le cookie de session. Aucun token n'est envoyé :
// le cookie HttpOnly suffit à identifier la session à fermer.
export async function logoutSession(token) {
  if (isDemoToken(token)) return
  try {
    await fetch(`${API_URL}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    })
  } catch {}
}
export const fetchUser = (options = {}) => request('/api/user', options)
export const fetchPeriods = () => request('/api/periods')
export const fetchGrades = (periodId) => request(`/api/grades${qs({ periodId })}`)
export const fetchTimetable = (from, to) => request(`/api/timetable${qs({ from, to })}`)
export const fetchHomeworks = (from, to) => request(`/api/homeworks${qs({ from, to })}`)
export const fetchVieScolaire = () => request('/api/vie-scolaire')
export const fetchDiscussions = () => request('/api/discussions')
export const fetchDiscussionMessages = (id) => request(`/api/discussions/${encodeURIComponent(id)}/messages`)
export const sendDiscussionMessage = (id, content) => request(`/api/discussions/${encodeURIComponent(id)}/messages`, {
  method: 'POST',
  body: JSON.stringify({ content }),
})
export const markDiscussionRead = (id) => request(`/api/discussions/${encodeURIComponent(id)}/read`, { method: 'POST' })
export const pingHealth = () => request('/api/health')

export const toggleHomeworkDone = (id, done) => request(`/api/homeworks/${encodeURIComponent(id)}/done`, {
  method: 'PUT',
  body: JSON.stringify({ done }),
})
