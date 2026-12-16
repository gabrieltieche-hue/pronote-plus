import { useState, useRef, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { login, COOKIE_SESSION } from '../services/api'
import { useApp } from '../context/AppContext'
import { Logo } from '../components/Logo'
import {
  IconEye, IconEyeOff, IconShield, IconCalendar, IconChart, IconMail,
  IconUser, IconUsers, IconArrowLeft,
} from '../components/Icons'
import { UrlHelpButton, UrlHelpPopover } from '../components/UrlHelp'

// Miroir client de l'allowlist serveur (C2) : retour immédiat pour
// l'élève, le serveur reste l'autorité. Adresse Pronote directe en
// HTTPS uniquement, hôtes index-education.net / pronote.toutemonannee.com.
function pronoteUrlError(value) {
  let parsed
  try {
    parsed = new URL(value)
  } catch {
    return "Cette adresse ne ressemble pas à une adresse Pronote directe (ex. https://monlycee.index-education.net/pronote)."
  }
  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '')
  const allowedHost = hostname === 'index-education.net'
    || hostname.endsWith('.index-education.net')
    || hostname === 'pronote.toutemonannee.com'
    || hostname.endsWith('.pronote.toutemonannee.com')
  if (parsed.protocol !== 'https:' || !allowedHost || (parsed.port && parsed.port !== '443')) {
    return "Cette adresse ne ressemble pas à une adresse Pronote directe. Utilise l'adresse de ton établissement en https://…index-education.net/pronote ou https://…pronote.toutemonannee.com (les adresses d'ENT ne sont pas acceptées ici)."
  }
  return ''
}

const KIND_LABELS = {
  student: { label: 'Élève', icon: IconUser },
  parent: { label: 'Parent', icon: IconUsers },
}

export default function Login() {
  const navigate = useNavigate()
  const { setToken, setUser, prefs, updatePrefs, startDemo } = useApp()
  const [url, setUrl] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [kind, setKind] = useState('student')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [helpAnchor, setHelpAnchor] = useState(null)
  const [rememberUrl, setRememberUrl] = useState(() => prefs.rememberUrl !== false)
  const urlInputRef = useRef(null)

  useEffect(() => {
    try {
      if (prefs.rememberUrl !== false) {
        const saved = localStorage.getItem('pronoteplus-last-url')
        if (saved) setUrl(saved)
      }
      urlInputRef.current?.focus()
    } catch {}
  }, [prefs.rememberUrl])

  useEffect(() => {
    setRememberUrl(prefs.rememberUrl !== false)
  }, [prefs.rememberUrl])

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (!url.trim() || !username.trim() || !password) {
      setError('Tous les champs sont obligatoires.')
      return
    }
    const urlError = pronoteUrlError(url.trim())
    if (urlError) {
      setError(urlError)
      return
    }
    setLoading(true)
    try {
      const data = await login(url.trim(), username.trim(), password, kind)
      // Le serveur ne renvoie plus de token : la session vit dans le
      // cookie HttpOnly, on ne garde qu'un marqueur mémoire.
      setToken(COOKIE_SESSION)
      setUser(data.user)
      if (rememberUrl) {
        try { localStorage.setItem('pronoteplus-last-url', url.trim()) } catch {}
      } else {
        try { localStorage.removeItem('pronoteplus-last-url') } catch {}
      }
      navigate('/app', { replace: true })
    } catch (err) {
      setError(err.message || 'Erreur inconnue')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-layout">
        <section className="auth-showcase animate-go-in">
          <div className="auth-copy">
            <Link
              to="/"
              aria-label="Pronote+ — retour à l’accueil"
              style={{ textDecoration: 'none', color: '#F5F1E6', display: 'inline-flex', alignItems: 'center', minHeight: 44 }}
            >
              <Logo size={34} withText={true} />
            </Link>
            <h1>
              Tout ton Pronote,
              <br />
              enfin <span style={{ color: 'rgb(var(--highlight))' }}>lisible</span>.
            </h1>
            <p>
              Connecte-toi avec tes identifiants Pronote habituels. Aucun compte Pronote+ à créer,
              rien à installer.
            </p>
          </div>

          <div className="auth-points" style={{ gridTemplateColumns: '1fr' }}>
            <FeaturePoint
              icon={<IconChart size={20} />}
              title="Moyennes et simulateur"
              text="Tes moyennes par matière, coefficients compris — et la note qu’il te faut au prochain DS pour viser ton objectif."
            />
            <FeaturePoint
              icon={<IconCalendar size={20} />}
              title="Emploi du temps et devoirs"
              text="Ta semaine de cours avec professeurs et salles, et le cahier de texte où tu coches ce qui est fait."
            />
            <FeaturePoint
              icon={<IconMail size={20} />}
              title="Messagerie et vie scolaire"
              text="Tes discussions Pronote en lecture et en envoi, tes absences et retards au même endroit."
            />
          </div>

          <p
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              margin: 'auto 0 0',
              paddingTop: 8,
              fontSize: 'var(--font-size-13)',
              lineHeight: 1.55,
              color: 'rgba(245, 241, 230, 0.72)',
            }}
          >
            <span style={{ color: 'rgb(var(--highlight))', flexShrink: 0, marginTop: 1 }}>
              <IconShield size={17} />
            </span>
            <span>
              Outil libre et non officiel, non affilié à Index Éducation. Ton mot de passe est
              chiffré en AES-256-GCM, jamais stocké en clair.
            </span>
          </p>
        </section>

        <div
          className="auth-card-wrap animate-go-in"
          style={{ display: 'block', padding: 'clamp(24px, 3vw, 36px)', alignSelf: 'stretch' }}
        >
          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'var(--font-size-28, 2.8rem)',
              fontWeight: 800,
              letterSpacing: '-0.02em',
              lineHeight: 1.1,
              margin: '0 0 8px',
            }}
          >
            Connexion Pronote
          </h1>
          <p style={{ fontSize: 'var(--font-size-14)', color: 'rgb(var(--text-color-alt))', margin: '0 0 24px', lineHeight: 1.55 }}>
            Avec ton compte élève ou parent, comme sur Pronote.
          </p>

          <div className="auth-kind-grid" role="group" aria-label="Type de compte" style={{ marginBottom: 20 }}>
            {Object.entries(KIND_LABELS).map(([key, info]) => {
              const KindIcon = info.icon
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setKind(key)}
                  aria-pressed={kind === key}
                  className={`auth-kind-btn ${kind === key ? 'is-active' : ''}`}
                >
                  <KindIcon size={19} />
                  <span>{info.label}</span>
                </button>
              )
            })}
          </div>

          {error && (
            <div className="edp-alert error" role="alert" style={{ marginBottom: 16 }}>
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <Field
              id="login-url"
              label="URL de l’établissement"
              help={
                <UrlHelpButton
                  onShow={(e) => setHelpAnchor(e.currentTarget.getBoundingClientRect())}
                />
              }
            >
              <input
                id="login-url"
                ref={urlInputRef}
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://monlycee.index-education.net/pronote"
                className="edp-input"
                required
                autoComplete="url"
                inputMode="url"
                spellCheck={false}
              />
              <p style={{ margin: '8px 0 0', fontSize: 'var(--font-size-13)', lineHeight: 1.5, color: 'rgb(var(--text-color-alt))' }}>
                Utilise l'adresse directe de ton Pronote (en <strong>index-education.net</strong> ou <strong>pronote.toutemonannee.com</strong>).
                Si ton lycée passe par un ENT (MonLycée.net, Éclat, ENT régional…), la connexion
                directe ne marche pas encore ici : essaie d'abord la démo, on travaille dessus.
              </p>
            </Field>

            <Field id="login-username" label="Identifiant">
              <input
                id="login-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ton identifiant Pronote"
                className="edp-input"
                required
                autoComplete="username"
                spellCheck={false}
              />
            </Field>

            <Field id="login-password" label="Mot de passe">
              <div style={{ position: 'relative' }}>
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Ton mot de passe"
                  className="edp-input"
                  required
                  autoComplete="current-password"
                  style={{ paddingRight: 52 }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    position: 'absolute',
                    right: 2,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: 44,
                    height: 44,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'none',
                    border: 'none',
                    borderRadius: 10,
                    cursor: 'pointer',
                    color: 'rgb(var(--text-color-alt))',
                  }}
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <IconEyeOff size={19} /> : <IconEye size={19} />}
                </button>
              </div>
            </Field>

            <label className="auth-remember">
              <input
                type="checkbox"
                checked={rememberUrl}
                onChange={(e) => {
                  setRememberUrl(e.target.checked)
                  updatePrefs({ rememberUrl: e.target.checked })
                }}
              />
              <span>Se souvenir de l’URL uniquement</span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="edp-btn"
              style={{ width: '100%', fontSize: 'var(--font-size-16)', padding: '13px 24px' }}
            >
              {loading ? 'Connexion… (le serveur peut mettre ~1 min à se réveiller)' : 'Se connecter'}
            </button>
          </form>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '24px 0 16px' }} aria-hidden="true">
            <span style={{ flex: 1, height: 1, background: 'rgba(var(--border-color-contrast), 0.95)' }} />
            <span style={{ fontSize: 'var(--font-size-12)', color: 'rgb(var(--text-color-alt))', fontWeight: 600 }}>ou</span>
            <span style={{ flex: 1, height: 1, background: 'rgba(var(--border-color-contrast), 0.95)' }} />
          </div>

          <button
            type="button"
            onClick={() => { startDemo(); navigate('/app', { replace: true }) }}
            className="edp-btn-ghost"
            style={{ width: '100%', fontSize: 'var(--font-size-15)', padding: '12px 24px', cursor: 'pointer' }}
          >
            Essayer la démo — sans compte
          </button>
          <p style={{ fontSize: 'var(--font-size-12)', color: 'rgb(var(--text-color-alt))', textAlign: 'center', margin: '10px 0 0', lineHeight: 1.5 }}>
            Données fictives, aucun identifiant demandé, rien n’est envoyé à Pronote.
          </p>

          <p
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
              fontSize: 'var(--font-size-12)',
              color: 'rgb(var(--text-color-alt))',
              margin: '22px 0 0',
              lineHeight: 1.55,
            }}
          >
            <span style={{ color: 'rgb(var(--pen))', flexShrink: 0, marginTop: 1 }}>
              <IconShield size={15} />
            </span>
            <span>
              Ton mot de passe est chiffré en AES-256-GCM côté serveur et n’est jamais stocké en
              clair. Seule l’URL peut être mémorisée, si tu coches la case ci-dessus.
            </span>
          </p>

          <Link
            to="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              minHeight: 44,
              marginTop: 14,
              fontSize: 'var(--font-size-14)',
              fontWeight: 600,
              color: 'rgb(var(--pen))',
              textDecoration: 'none',
            }}
          >
            <IconArrowLeft size={15} />
            Retour à l’accueil
          </Link>
        </div>
      </div>

      {helpAnchor && (
        <UrlHelpPopover
          anchorRect={helpAnchor}
          onClose={() => setHelpAnchor(null)}
        />
      )}
    </div>
  )
}

function FeaturePoint({ icon, title, text }) {
  return (
    <div className="auth-point" style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
      <div style={{ flexShrink: 0, marginTop: 1 }}>{icon}</div>
      <div style={{ minWidth: 0 }}>
        <strong style={{ display: 'block', marginBottom: 3 }}>{title}</strong>
        <span style={{ display: 'block' }}>{text}</span>
      </div>
    </div>
  )
}

function Field({ id, label, help, children }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
        <label
          htmlFor={id}
          style={{ fontSize: 'var(--font-size-13)', color: 'rgb(var(--text-color-main))', fontWeight: 700 }}
        >
          {label}
        </label>
        {help}
      </div>
      {children}
    </div>
  )
}
