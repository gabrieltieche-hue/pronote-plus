import { useNavigate, Link } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { Logo } from '../components/Logo'
import { IconSun, IconMoon, IconArrowRight, IconShield } from '../components/Icons'

const changes = [
  {
    num: '01',
    title: 'Des moyennes que tu peux vérifier',
    desc: 'Moyenne générale et par matière, coefficients compris, comparées à celles de la classe. Et le simulateur répond à la vraie question : « il me faut combien au prochain DS pour viser 15 ? »',
  },
  {
    num: '02',
    title: 'Un emploi du temps qui se lit',
    desc: 'Ta semaine en grille, cours par cours, avec le professeur et la salle de chacun. Tu trouves ton prochain cours en un coup d’œil, pas en trois menus.',
  },
  {
    num: '03',
    title: 'Des devoirs que tu coches',
    desc: 'Le cahier de texte trié par jour et par matière. Tu coches ce qui est fait, et la liste de ce qui reste à faire se met à jour.',
  },
  {
    num: '04',
    title: 'Vie scolaire et messagerie, sans rouvrir Pronote',
    desc: 'Absences, retards, sanctions et observations regroupés au même endroit. Tes discussions Pronote en lecture et en envoi, directement ici.',
  },
]

const trust = [
  {
    title: 'Mot de passe chiffré, jamais en clair',
    desc: 'Tes identifiants Pronote sont chiffrés en AES-256-GCM côté serveur. Ils ne sont jamais stockés en clair, ni transmis à un service tiers.',
  },
  {
    title: 'Open-source, auto-hébergeable',
    desc: 'Le code est public sous licence MIT : tu peux le lire, et même héberger Pronote+ toi-même pour qu’aucun serveur central ne voie tes données.',
  },
  {
    title: 'Sans pub, sans tracking',
    desc: 'Gratuit, sans premium, sans télémétrie. Pronote+ est un outil libre et non officiel, développé par un élève — non affilié à Index Éducation.',
  },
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

      {/* HERO — texte à gauche, capture réelle à droite */}
      <section style={{ ...container, paddingTop: 'clamp(40px, 7vw, 84px)', paddingBottom: 'clamp(40px, 6vw, 72px)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'clamp(28px, 4vw, 56px)' }}>
          <div style={{ flex: '1 1 420px', minWidth: 0 }}>
            <p className="lp-kicker" style={{ margin: '0 0 20px' }}>
              Outil libre et non officiel — non affilié à Index Éducation
            </p>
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
              Pronote+ se connecte à ton vrai compte Pronote et remet en ordre notes, moyennes,
              emploi du temps, devoirs et messagerie. Gratuit, open-source, sans pub — et sans
              compte à créer.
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
                Se connecter avec Pronote
              </button>
            </div>
            <p style={{ fontSize: 'var(--font-size-13)', color: 'rgb(var(--text-color-alt))', margin: '16px 0 0', lineHeight: 1.5 }}>
              La démo tourne avec des données fictives : aucun identifiant demandé, rien n’est
              envoyé à Pronote.
            </p>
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
              Le tableau de bord, tel quel — capture de la démo, données fictives.
            </figcaption>
          </figure>
        </div>
      </section>

      {/* CE QUE ÇA CHANGE */}
      <section style={{ ...container, paddingBottom: 'clamp(44px, 6vw, 76px)' }}>
        <h2
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 'clamp(2.8rem, 4.5vw, 4rem)',
            fontWeight: 800,
            letterSpacing: '-0.025em',
            lineHeight: 1.05,
            margin: '0 0 10px',
          }}
        >
          Ce que ça change
        </h2>
        <p style={{ fontSize: 'var(--font-size-16)', color: 'rgb(var(--text-color-alt))', margin: '0 0 34px', maxWidth: '58ch', lineHeight: 1.55 }}>
          Mêmes données que Pronote, lues autrement. Quatre exemples concrets :
        </p>
        <div>
          {changes.map((item, i) => (
            <article
              key={item.num}
              className="lp-feature-row"
              style={{
                display: 'flex',
                gap: 'clamp(16px, 3vw, 40px)',
                alignItems: 'flex-start',
                borderBottom: i === changes.length - 1 ? '2px solid rgb(var(--text-color-main))' : undefined,
              }}
            >
              <span className="lp-num" aria-hidden="true" style={{ paddingTop: 6, minWidth: 34 }}>
                {item.num}
              </span>
              <div style={{ minWidth: 0 }}>
                <h3>{item.title}</h3>
                <p>{item.desc}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* CONFIANCE / SÉCURITÉ */}
      <section style={{ ...container, paddingBottom: 'clamp(44px, 6vw, 72px)' }}>
        <div
          style={{
            borderTop: '2px solid rgb(var(--text-color-main))',
            paddingTop: 30,
            display: 'flex',
            flexWrap: 'wrap',
            gap: 'clamp(24px, 4vw, 56px)',
          }}
        >
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <div style={{ color: 'rgb(var(--pen))', marginBottom: 12 }}>
              <IconShield size={26} />
            </div>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 'var(--font-size-28, 2.8rem)',
                fontWeight: 800,
                letterSpacing: '-0.02em',
                lineHeight: 1.1,
                margin: 0,
              }}
            >
              Ce qu’on fait de tes identifiants
            </h2>
          </div>
          <div
            style={{
              flex: '2 1 480px',
              minWidth: 0,
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
              gap: '26px 36px',
            }}
          >
            {trust.map((item) => (
              <div key={item.title}>
                <h3 style={{ fontSize: 'var(--font-size-16)', fontWeight: 750, margin: '0 0 6px', letterSpacing: '-0.01em' }}>
                  {item.title}
                </h3>
                <p style={{ fontSize: 'var(--font-size-14)', color: 'rgb(var(--text-color-alt))', lineHeight: 1.6, margin: 0 }}>
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA FINAL */}
      <section style={{ ...container, paddingBottom: 'clamp(48px, 7vw, 84px)' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 24,
            borderTop: '1px solid rgba(var(--border-color-contrast), 0.95)',
            paddingTop: 36,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 'clamp(2.4rem, 3.6vw, 3.4rem)',
                fontWeight: 800,
                letterSpacing: '-0.025em',
                lineHeight: 1.08,
                margin: '0 0 8px',
              }}
            >
              Commence par la démo.
            </h2>
            <p style={{ fontSize: 'var(--font-size-15)', color: 'rgb(var(--text-color-alt))', margin: 0, lineHeight: 1.55 }}>
              Trente secondes pour voir à quoi ça ressemble — connecte-toi quand tu es convaincu.
            </p>
          </div>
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
              Se connecter avec Pronote
            </button>
          </div>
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
              Pronote+ v0.3.2 — pensé pour les élèves
            </p>
            <p style={{ margin: 0 }}>
              Non affilié à Index Éducation / Pronote · Open-source · Licence MIT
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
