import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Header } from '../components/Header'
import { Window, WindowHeader, WindowContent } from '../components/Window'
import { PageShell, PageHeader } from '../components/PageShell'
import { ToggleSwitch } from '../components/ToggleSwitch'
import { LoadingBlock } from '../components/Loading'
import { ErrorDisplay } from '../components/ErrorDisplay'
import { useApp } from '../context/AppContext'
import { useApiAuth, useApiResource } from '../utils/hooks'
import { fetchUser } from '../services/api'
import { IconSettings, IconUser, IconSchool, IconShield, IconInfo, IconSun, IconMoon } from '../components/Icons'

export default function Settings() {
  useApiAuth()
  const navigate = useNavigate()
  const { token, prefs, updatePrefs, addToast, themePref, setTheme, logout } = useApp()
  const [lastSync, setLastSync] = useState(null)

  useEffect(() => {
    if (!token) navigate('/login', { replace: true })
  }, [token, navigate])

  const { data: user, loading, error, refetch } = useApiResource(
    () => fetchUser(),
    { deps: [token], skip: !token }
  )

  function updatePref(key, value) {
    updatePrefs({ [key]: value })
    addToast({ type: 'success', title: 'Préférence enregistrée' })
  }

  useEffect(() => {
    if (user) setLastSync(new Date().toISOString())
  }, [user])

  function handleReset() {
    if (window.confirm('Réinitialiser toutes les préférences ?')) {
      updatePrefs({
        showClassAverage: true,
        showOverallAverage: true,
        normalizeGrades: true,
        defaultPeriod: 'current',
        weekStartsOn: 1,
        reduceMotion: false,
        rememberUrl: true,
      })
      addToast({ type: 'success', title: 'Préférences réinitialisées' })
    }
  }

  return (
    <PageShell>
      <Header onRefresh={refetch} lastSync={lastSync} loading={loading} />

      <PageHeader title="Paramètres" />

      {error && !loading && (
        <Window>
          <WindowContent>
            <ErrorDisplay error={error} onRetry={refetch} onLogout={logout} />
          </WindowContent>
        </Window>
      )}

      {!error && (
        <div className="settings-grid animate-fade-in">
          <div className="settings-stack">
            <Window>
              <WindowHeader>
                <h2><IconUser size={18} /> Mon compte</h2>
              </WindowHeader>
              <WindowContent>
                {loading && !user && <LoadingBlock lines={4} />}
                {user && (
                  <>
                    <div className="settings-summary">
                      <Row label="Nom" value={user.name} />
                      <Row label="Classe" value={user.class} />
                      <Row label="Établissement" value={user.establishment} />
                      <Row label="Type de compte" value={user.kind === 'parent' ? 'Parent' : 'Élève'} />
                    </div>
                  </>
                )}
              </WindowContent>
            </Window>

            <Window>
              <WindowHeader>
                <h2><IconSettings size={18} /> Apparence</h2>
              </WindowHeader>
              <WindowContent>
                <div style={{ display: 'flex', gap: 6, padding: 4, background: 'rgb(var(--background-color-1))', borderRadius: 12, marginTop: 16, flexWrap: 'wrap' }}>
                  {[
                    { value: 'system', label: 'Système', icon: <IconSettings size={14} /> },
                    { value: 'dark', label: 'Sombre', icon: <IconMoon size={14} /> },
                    { value: 'light', label: 'Clair', icon: <IconSun size={14} /> },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={themePref === opt.value}
                      onClick={() => setTheme(opt.value)}
                      className={themePref === opt.value ? 'edp-btn' : 'edp-btn-ghost'}
                      style={{ flex: '1 1 140px' }}
                    >
                      {opt.icon}
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div style={{ marginTop: 12 }}>
                  <ToggleSwitch
                    label="Réduire les animations"
                    description="Transitions et animations coupées."
                    checked={!!prefs.reduceMotion}
                    onChange={(v) => updatePref('reduceMotion', v)}
                  />
                </div>
              </WindowContent>
            </Window>

            <Window>
              <WindowHeader>
                <h2><IconSchool size={18} /> Notes & moyennes</h2>
              </WindowHeader>
              <WindowContent>
                <ToggleSwitch
                  label="Afficher la moyenne générale"
                  description="Sur l’accueil et la page Notes."
                  checked={prefs.showOverallAverage !== false}
                  onChange={(v) => updatePref('showOverallAverage', v)}
                />
                <ToggleSwitch
                  label="Afficher la moyenne de classe"
                  description="Quand Pronote la communique."
                  checked={prefs.showClassAverage !== false}
                  onChange={(v) => updatePref('showClassAverage', v)}
                />
                <ToggleSwitch
                  label="Normaliser les notes sur /20"
                  description="Les notes sur /10, /5… sont ramenées sur /20."
                  checked={prefs.normalizeGrades !== false}
                  onChange={(v) => updatePref('normalizeGrades', v)}
                />
                <div style={{ marginTop: 16 }}>
                  <Label htmlFor="default-period">Période par défaut</Label>
                  <select
                    id="default-period"
                    value={prefs.defaultPeriod || 'current'}
                    onChange={(e) => updatePref('defaultPeriod', e.target.value)}
                    className="edp-input"
                    style={{ maxWidth: 320 }}
                  >
                    <option value="current">Période en cours</option>
                    <option value="first">Première période</option>
                    <option value="last">Dernière période</option>
                  </select>
                </div>
              </WindowContent>
            </Window>
          </div>

          <div className="settings-stack">
            <Window>
              <WindowHeader>
                <h2><IconShield size={18} /> Confidentialité</h2>
              </WindowHeader>
              <WindowContent>
                <ToggleSwitch
                  label="Se souvenir de l'URL Pronote"
                  description="L’adresse de ton Pronote est pré-remplie à la connexion."
                  checked={prefs.rememberUrl !== false}
                  onChange={(v) => updatePref('rememberUrl', v)}
                />
                <p style={{ fontSize: 'var(--font-size-13)', color: 'rgb(var(--text-color-alt))', lineHeight: 1.6, margin: '14px 0 0' }}>
                  Le mot de passe Pronote n’est jamais conservé en clair : il est chiffré côté serveur et ne sert
                  qu’à synchroniser tes données pendant la session.
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
                  <button type="button" className="edp-btn-ghost" onClick={handleReset}>
                    Réinitialiser les préférences
                  </button>
                  <button
                    type="button"
                    className="edp-btn edp-btn-danger"
                    onClick={async () => { await logout(); navigate('/', { replace: true }) }}
                  >
                    Se déconnecter
                  </button>
                </div>
              </WindowContent>
            </Window>

            <Window>
              <WindowHeader>
                <h2><IconInfo size={18} /> À propos</h2>
              </WindowHeader>
              <WindowContent>
                <div className="settings-summary">
                  <Row label="Version" value="0.3.2" />
                  <Row label="Licence" value="MIT (open-source)" />
                  <Row label="Affiliation" value="Aucune avec Index Éducation" />
                </div>
                <p style={{ fontSize: 'var(--font-size-13)', color: 'rgb(var(--text-color-alt))', lineHeight: 1.6, margin: '14px 0 0' }}>
                  Interface non officielle : les données viennent de ton compte Pronote.
                </p>
              </WindowContent>
            </Window>
          </div>
        </div>
      )}
    </PageShell>
  )
}

function Row({ label, value }) {
  return (
    <div className="settings-kv">
      <span style={{ color: 'rgb(var(--text-color-alt))', fontSize: 'var(--font-size-13)' }}>{label}</span>
      <span style={{ fontWeight: 'var(--font-weight-semi-bold)' }}>{value || '—'}</span>
    </div>
  )
}

function Label({ children, htmlFor }) {
  return (
    <label htmlFor={htmlFor} style={{
      display: 'block',
      fontSize: 'var(--font-size-13)',
      color: 'rgb(var(--text-color-alt))',
      fontWeight: 'var(--font-weight-semi-bold)',
      marginBottom: 6,
    }}>
      {children}
    </label>
  )
}
