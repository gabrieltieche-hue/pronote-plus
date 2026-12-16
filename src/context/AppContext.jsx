import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { configureApi, fetchUser, logoutSession, COOKIE_SESSION } from '../services/api'
import { DEMO_TOKEN, DEMO_USER, isDemoToken } from '../services/demo'

const AppContext = createContext(null)

const STORAGE_KEYS = {
  token: 'pronoteplus-token',
  user: 'pronoteplus-user',
  theme: 'pronoteplus-theme',
  prefs: 'pronoteplus-prefs',
}

const DEFAULT_PREFS = {
  theme: 'system',
  reduceMotion: false,
  showClassAverage: true,
  showOverallAverage: true,
  normalizeGrades: true,
  defaultPeriod: 'current',
  weekStartsOn: 1,
  lastUrl: null,
  rememberUrl: true,
}

// Routes protégées (miroir de ProtectedRoute dans App.jsx) : pendant la
// restauration de session, on n'y rend rien plutôt que de flasher une
// page protégée ou de rediriger vers /login avant de savoir si le
// cookie est encore valide.
const PROTECTED_PREFIXES = [
  '/app', '/grades', '/timetable', '/homeworks',
  '/vie-scolaire', '/messaging', '/recherche', '/settings',
]

function loadInitial() {
  let storedToken = null
  let user = null
  let theme = 'system'
  let prefs = { ...DEFAULT_PREFS }

  try { storedToken = localStorage.getItem(STORAGE_KEYS.token) || null } catch {}
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.user)
    if (raw) user = JSON.parse(raw)
  } catch {}

  // C1 — Cookie-only : un ancien token réel en localStorage est purgé
  // immédiatement et jamais relu. Seul le token démo (fictif) peut
  // persister. Une session réelle ne vit que dans le cookie HttpOnly ;
  // si un utilisateur est en cache, on tentera de la restaurer via le
  // cookie (fetchUser) avant d'afficher une page protégée.
  const isDemo = isDemoToken(storedToken) || user?.demo === true
  if (storedToken && !isDemoToken(storedToken)) {
    try { localStorage.removeItem(STORAGE_KEYS.token) } catch {}
  }
  if (isDemo && storedToken !== DEMO_TOKEN) {
    try { localStorage.setItem(STORAGE_KEYS.token, DEMO_TOKEN) } catch {}
  }
  const token = isDemo ? DEMO_TOKEN : null
  const needsRestore = !isDemo && !!user
  try {
    const t = localStorage.getItem(STORAGE_KEYS.theme)
    if (t === 'dark' || t === 'light' || t === 'system') theme = t
  } catch {}
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.prefs)
    if (raw) {
      const parsed = JSON.parse(raw)
      prefs = { ...DEFAULT_PREFS, ...parsed }
    }
  } catch {}

  return { token, user, theme, prefs, needsRestore }
}

function resolveTheme(themePref) {
  if (themePref === 'system') {
    if (typeof window === 'undefined') return 'dark'
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return themePref
}

export function AppProvider({ children }) {
  const [initial] = useState(loadInitial)
  const [token, setTokenState] = useState(initial.token)
  const [user, setUserState] = useState(initial.user)
  const [sessionRestoring, setSessionRestoring] = useState(initial.needsRestore)
  const location = useLocation()
  // Génération de session : toute action explicite (login, démo,
  // logout, 401 global) l'incrémente, ce qui invalide une restauration
  // encore en vol — elle ne doit jamais écraser une session plus récente.
  const sessionGenerationRef = useRef(0)
  const restorePromiseRef = useRef(null)
  const [themePref, setThemePref] = useState(initial.theme)
  const [prefs, setPrefs] = useState(initial.prefs)
  const [toasts, setToasts] = useState([])
  const toastIdRef = useRef(0)
  const [systemPrefersDark, setSystemPrefersDark] = useState(() => {
    if (typeof window === 'undefined') return true
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  })

  const resolvedTheme = themePref === 'system' ? (systemPrefersDark ? 'dark' : 'light') : themePref

  useEffect(() => {
    document.documentElement.classList.remove('dark', 'light')
    document.documentElement.classList.add(resolvedTheme)
    const meta = document.getElementById('theme-color-meta')
    if (meta) meta.setAttribute('content', resolvedTheme === 'dark' ? '#000000' : '#F2F2F7')
  }, [resolvedTheme])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e) => setSystemPrefersDark(e.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  const clearLocalSession = useCallback(() => {
    sessionGenerationRef.current += 1
    setTokenState(null)
    setUserState(null)
    try {
      localStorage.removeItem(STORAGE_KEYS.token)
      localStorage.removeItem(STORAGE_KEYS.user)
    } catch {}
  }, [])

  // Seul le token démo (fictif) est persisté. Toute autre valeur truthy
  // est normalisée en marqueur mémoire COOKIE_SESSION : même si un
  // appelant passait par erreur un vrai token, il ne serait ni gardé en
  // état ni écrit dans localStorage.
  const setToken = useCallback((newToken) => {
    sessionGenerationRef.current += 1
    if (isDemoToken(newToken)) {
      setTokenState(DEMO_TOKEN)
      try { localStorage.setItem(STORAGE_KEYS.token, DEMO_TOKEN) } catch {}
    } else if (newToken) {
      setTokenState(COOKIE_SESSION)
      try { localStorage.removeItem(STORAGE_KEYS.token) } catch {}
    } else {
      setTokenState(null)
      try { localStorage.removeItem(STORAGE_KEYS.token) } catch {}
    }
  }, [])

  const setUser = useCallback((newUser) => {
    setUserState(newUser)
    try {
      if (newUser) localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(newUser))
      else localStorage.removeItem(STORAGE_KEYS.user)
    } catch {}
  }, [])

  const toggleTheme = useCallback(() => {
    setThemePref((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark'
      try { localStorage.setItem(STORAGE_KEYS.theme, next) } catch {}
      return next
    })
  }, [])

  const setTheme = useCallback((newTheme) => {
    setThemePref(newTheme)
    try { localStorage.setItem(STORAGE_KEYS.theme, newTheme) } catch {}
  }, [])

  const updatePrefs = useCallback((updates) => {
    setPrefs((prev) => {
      const next = { ...prev, ...updates }
      try { localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(next)) } catch {}
      return next
    })
  }, [])

  const logout = useCallback(async ({ revoke = true } = {}) => {
    if (revoke && token && !isDemoToken(token)) {
      // Le serveur efface le cookie HttpOnly ; aucun token à envoyer.
      try { await logoutSession() } catch {}
    }
    clearLocalSession()
  }, [token, clearLocalSession])

  // api.js a besoin du token courant uniquement pour détecter le mode
  // démo (le réel passe par le cookie). Configuré pendant le rendu du
  // provider, donc avant le montage/effets des pages enfants — pas de
  // fenêtre où un appel démo partirait en vrai réseau. useApiAuth
  // (utils/hooks) peut ensuite surcharger onUnauthorized ; les deux
  // chemins déconnectent localement, ProtectedRoute redirige.
  configureApi({ getToken: () => token, onUnauthorized: clearLocalSession })

  // Restauration de session au chargement : utilisateur en cache mais
  // aucun token lisible (cookie HttpOnly). On vérifie le cookie auprès
  // du serveur une seule fois. 401 = cookie absent/expiré/invalide :
  // déconnexion locale propre, ProtectedRoute redirigera vers /login.
  // Autre erreur (réseau, 5xx, Pronote injoignable) : l'authentification
  // cookie a pu réussir côté serveur avant l'échec, on garde donc la
  // session et l'utilisateur en cache ; les pages afficheront l'erreur
  // et l'élève pourra se déconnecter manuellement si besoin.
  useEffect(() => {
    if (!initial.needsRestore) return
    const generation = sessionGenerationRef.current
    if (!restorePromiseRef.current) {
      restorePromiseRef.current = fetchUser({ suppressUnauthorized: true })
    }
    let cancelled = false
    restorePromiseRef.current
      .then((freshUser) => {
        if (cancelled || sessionGenerationRef.current !== generation) return
        setUserState(freshUser)
        try { localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(freshUser)) } catch {}
        setTokenState(COOKIE_SESSION)
        try { localStorage.removeItem(STORAGE_KEYS.token) } catch {}
      })
      .catch((err) => {
        if (cancelled || sessionGenerationRef.current !== generation) return
        if (err?.status === 401) {
          clearLocalSession()
        } else {
          setTokenState(COOKIE_SESSION)
        }
      })
      .finally(() => {
        if (!cancelled) setSessionRestoring(false)
      })
    return () => { cancelled = true }
  }, [initial.needsRestore, clearLocalSession])

  const addToast = useCallback((toast) => {
    const id = ++toastIdRef.current
    const t = { id, type: 'info', duration: 4500, ...toast }
    setToasts((prev) => [...prev, t])
    if (t.duration > 0) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((x) => x.id !== id))
      }, t.duration)
    }
    return id
  }, [])

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const isDemo = isDemoToken(token)

  const startDemo = useCallback(() => {
    setToken(DEMO_TOKEN)
    setUser({ ...DEMO_USER })
  }, [setToken, setUser])

  const value = {
    token, user, theme: resolvedTheme, themePref, prefs, toasts, isDemo, sessionRestoring,
    setToken, setUser, toggleTheme, setTheme, updatePrefs, logout, addToast, dismissToast,
    startDemo,
  }

  // Pendant la restauration, une route protégée attend (pas de flash de
  // page protégée cassée, pas de redirection prématurée vers /login, le
  // lien profond est conservé). Les pages publiques s'affichent
  // normalement ; si la restauration réussit depuis /login, la route
  // bascule d'elle-même vers /app.
  const onProtectedRoute = PROTECTED_PREFIXES.some(
    (prefix) => location.pathname === prefix || location.pathname.startsWith(`${prefix}/`),
  )
  if (sessionRestoring && onProtectedRoute) {
    return (
      <div
        role="status"
        aria-live="polite"
        style={{
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          background: 'rgb(var(--background-color-1))',
          color: 'rgb(var(--text-color-main))',
          fontFamily: 'inherit',
          fontSize: 'var(--font-size-15, 15px)',
        }}
      >
        Restauration de ta session…
      </div>
    )
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used within AppProvider')
  return ctx
}
