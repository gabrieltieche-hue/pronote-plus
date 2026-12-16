import { useNavigate, Link } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { Logo } from '../components/Logo'
import { IconSun, IconMoon, IconArrowRight } from '../components/Icons'

const benefits = [
  'Moyennes et simulateur',
  'Emploi du temps clair',
  'Devoirs à cocher',
  'Messagerie intégrée',
]

const container = { maxWidth: 1180, margin: '0 auto', padding: '0 20px' }

export default function Landing() {
  const navigate = useNavigate()
  const { token, user, theme, toggleTheme, startDemo } = useApp()

  function tryDemo() {
    startDemo()
    navigate('/app')
  }

  return (
    <div className="animate-fade-in">
      {/* NAV */}
      <nav
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 50,
          backgroundColor: 'rgba(var(--background-color-0), 0.88)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          borderBottom: '1px solid rgba(var(--border-color-contrast), 0.9)',
        }}
      >
        <div
          style={{
            ...container,
            minHeight: 64,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <Link
            to="/"
            aria-label="Pronote+ — accueil"
            style={{ textDecoration: 'none', color: 'inherit', display: 'inline-flex', alignItems: 'center', minHeight: 44 }}
          >
            <Logo size={32} withText={true} />
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={toggleTheme}
              className="icon-btn"
              title={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
              aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
            >
              {theme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
            </button>
            {token ? (
              <>
                <span style={{ fontSize: 'var(--font-size-14)', color: 'rgb(var(--text-color-alt))', fontWeight: 600 }}>
                  {user?.name ? user.name.split(' ')[0] : 'Connecté'}
                </span>
                <button type="button" onClick={() => navigate('/app')} className="edp-btn">
                  Mon tableau
                </button>
              </>
            ) : (
              <button type="button" onClick={() => navigate('/login')} className="edp-btn">
                Se connecter
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* HERO — titre, une phrase, deux boutons, capture réelle */}
      <section style={{ ...container, paddingTop: 'clamp(40px, 7vw, 84px)', paddingBottom: 'clamp(40px, 6vw, 72px)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'clamp(28px, 4vw, 56px)' }}>
          <div style={{ flex: '1 1 420px', minWidth: 0 }}>
            <h1 className="lp-hero-title">
              Ton Pronote,
              <br />
              enfin <span className="hl">lisible</span>.
            </h1>
            <p
              style={{
                fontSize: 'var(--font-size-18)',
                color: 'rgb(var(--text-color-alt))',
                lineHeight: 1.55,
                maxWidth: '46ch',
                margin: '22px 0 30px',
              }}
            >
              Notes, emploi du temps, devoirs et messagerie, remis en ordre. Gratuit,
              open-source, sans pub.
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={tryDemo}
                className="edp-btn"
                style={{ fontSize: 'var(--font-size-16)', padding: '13px 26px' }}
              >
                Essayer la démo
                <IconArrowRight size={16} />
              </button>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="edp-btn-ghost"
                style={{ fontSize: 'var(--font-size-16)', padding: '13px 26px', cursor: 'pointer' }}
              >
                Se connecter
              </button>
            </div>
          </div>

          <figure style={{ flex: '1.15 1 460px', minWidth: 0, margin: 0 }}>
            <div className="lp-shot">
              <img
                src="/landing-dashboard.png"
                alt="Le tableau de bord de Pronote+ : moyenne générale, cours du jour et devoirs à venir"
                width={1280}
                height={800}
                loading="eager"
              />
            </div>
            <figcaption
              style={{
                fontSize: 'var(--font-size-13)',
                color: 'rgb(var(--text-color-alt))',
                marginTop: 12,
              }}
            >
              Capture de la démo — données fictives.
            </figcaption>
          </figure>
        </div>
      </section>

      {/* BÉNÉFICES — quatre, en quelques mots */}
      <section style={{ ...container, paddingBottom: 'clamp(44px, 6vw, 76px)' }}>
        <div>
          {benefits.map((label, i) => (
            <article
              key={label}
              className="lp-feature-row"
              style={{
                display: 'flex',
                gap: 'clamp(16px, 3vw, 40px)',
                alignItems: 'flex-start',
                borderBottom: i === benefits.length - 1 ? '2px solid rgb(var(--text-color-main))' : undefined,
              }}
            >
              <h3>{label}</h3>
            </article>
          ))}
        </div>
      </section>

      {/* FOOTER */}
      <footer style={{ borderTop: '1px solid rgba(var(--border-color-contrast), 0.95)' }}>
        <div
          style={{
            ...container,
            paddingTop: 26,
            paddingBottom: 30,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px 28px',
            fontSize: 'var(--font-size-13)',
            color: 'rgb(var(--text-color-alt))',
          }}
        >
          <div>
            <p style={{ margin: '0 0 3px', fontWeight: 650, color: 'rgb(var(--text-color-main))' }}>
              Pronote+ v0.3.2
            </p>
            <p style={{ margin: 0 }}>
              Non affilié à Index Éducation · Open-source (MIT) · Mot de passe chiffré, jamais en clair
            </p>
          </div>
          <nav aria-label="Pied de page" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={tryDemo}
              style={{
                minHeight: 44,
                padding: '10px 12px',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                fontSize: 'var(--font-size-14)',
                fontWeight: 600,
                color: 'rgb(var(--pen))',
              }}
            >
              Démo
            </button>
            <Link
              to="/login"
              style={{
                minHeight: 44,
                padding: '10px 12px',
                display: 'inline-flex',
                alignItems: 'center',
                fontSize: 'var(--font-size-14)',
                fontWeight: 600,
                color: 'rgb(var(--pen))',
                textDecoration: 'none',
              }}
            >
              Se connecter
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
