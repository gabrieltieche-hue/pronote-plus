# Pronote+

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/gabrieltieche-hue/pronote-plus/actions/workflows/ci.yml/badge.svg)](https://github.com/gabrieltieche-hue/pronote-plus/actions/workflows/ci.yml)

**Pronote+ is a free, open-source alternative interface for Pronote** — the
school platform used daily by millions of students, parents and teachers in
France. Built on [Pawnote](https://github.com/LiterateInk/Pawnote), it connects
to your real Pronote account and adds a modern view of grades, averages,
timetables and homework, plus a "what grade do I need on the next test?"
simulator. No ads, no extra account, no tracking.

Maintained solo by [Gabriel Tieche](https://github.com/gabrieltieche-hue) since
June 2026. Because it handles real school credentials, security is a first-class
concern: AES-256-GCM credential encryption, signed JWT sessions, rate limiting,
Helmet/CSP and SSRF guards — see [SECURITY.md](SECURITY.md). Contributions
welcome: [CONTRIBUTING.md](CONTRIBUTING.md) · [CHANGELOG.md](CHANGELOG.md)

## ▶ Live demo

**Try it instantly, no account needed:** https://gabrieltieche-hue.github.io/pronote-plus/?demo=1
(Fictional data, nothing is sent to Pronote.)

![Pronote+ dashboard (demo data)](docs/screenshots/03-dashboard-demo-desktop.png)

| Grade simulator | Timetable |
|---|---|
| ![Grade simulator](docs/screenshots/05-simulateur-desktop.png) | ![Timetable](docs/screenshots/06-edt-desktop.png) |

---

> L'interface augmentée de Pronote, libre et open-source.

Pronote+ se connecte à **ton vrai compte Pronote** (via la librairie [Pawnote](https://github.com/LiterateInk/Pawnote)) et te donne une vue moderne de tes notes, moyennes, emploi du temps et devoirs — sans pub, sans compte Pronote+ à créer, sans rien payer.

## Stack

- **Frontend** : React 18 + Vite 6 + Tailwind 3
- **Backend** : Node.js 18+ + Express 4 + Pawnote (reverse-engineered Pronote API)
- **Design** : Clone d'Ecole Directe Plus (CSS variables, Window system, badges de notes, dark/light)
- **Déploiement** : Railway / Render / Fly.io (gratuit)

## Démarrage local

```bash
# 1. Installer
npm install

# 2. Configurer le serveur
cp .env.example .env
# Édite .env et mets JWT_SECRET + ENCRYPTION_KEY (32+ caractères aléatoires)

# 3. Lancer en mode dev (client + serveur en parallèle)
npm run dev

# Le client est sur http://localhost:5173
# Le serveur est sur http://localhost:3001
```

## Build de production

```bash
npm run build      # build le frontend dans dist/
npm start          # lance le serveur (sert le dist/ statique)
```

## Déploiement sur Railway

1. Crée un nouveau service sur [Railway](https://railway.app) depuis ce repo
2. Railway détecte `railway.json` + `nixpacks.toml` automatiquement
3. Ajoute les variables d'environnement :
   - `JWT_SECRET` (obligatoire) — 64 caractères aléatoires
   - `ENCRYPTION_KEY` (obligatoire) — clé séparée pour chiffrer les secrets Pronote
   - `CORS_ORIGIN` — domaine de ton app, ex `https://pronote-plus.up.railway.app`
4. Railway te donne une URL publique. C'est tout.

## Héberger (Render Free)

Le repo contient un Blueprint [`render.yaml`](render.yaml) prêt à l'emploi :
sur [Render](https://render.com), crée un nouveau **Blueprint** depuis ce
repo, le service web gratuit se configure tout seul. `JWT_SECRET` et
`ENCRYPTION_KEY` sont générés par Render (aucun secret dans le repo) ;
`CORS_ORIGIN` peut rester vide, le serveur sert le client en même origine.
Ne régénère jamais ces deux clés à la légère : les changer déconnecte tous
les élèves.

À savoir, en toute honnêteté :

- **Le plan gratuit dort après 15 minutes sans trafic** et met environ
  1 minute à se réveiller : le premier élève du matin attend. La bande
  passante incluse est faible : parfait pour tester avec une classe,
  pas pour un usage massif.
- **Les sessions sont stateless** : le token de l'élève contient ses
  identifiants Pronote chiffrés côté serveur (AES-256-GCM), donc un
  redémarrage ou un réveil ne déconnecte personne. Le token voyage en
  cookie `HttpOnly` (le Bearer reste accepté pour le client actuel, qui
  le stocke encore dans `localStorage` — limite connue). Contrepartie
  assumée : **un token ne peut pas être révoqué côté serveur avant son
  expiration** (7 jours) ; le logout efface le cookie côté client.
  Chaque élève a en plus un `deviceUUID` unique dérivé côté serveur,
  il n'y a plus d'identifiant d'appareil partagé.
- **Limite ENT/Pawnote** : Pawnote ne gère pas nativement les connexions
  via ENT, donc selon l'établissement, certains élèves ne pourront pas
  se connecter. C'est une limite réelle de l'outil, pas un bug d'hébergement.

## Fonctionnalités v0.3

- Connexion au vrai Pronote (élève / parent / prof)
- Import automatique des notes, moyennes, coefficients
- Sélecteur de période (trimestre/semestre)
- Moyenne générale + par matière + vs classe
- Simulateur « j'ai besoin de combien au prochain DS ? »
- Mode sombre / clair / auto (suit le système)
- **Emploi du temps de la semaine** (vue grille, navigation, détail des cours)
- **Liste des devoirs à venir** (recherche, filtre par matière, groupage par jour)
- **Vie scolaire** (absences, retards, sanctions, observations)
- **Messagerie** (lecture, envoi, marquage lu)
- **Paramètres** (apparence, confidentialité, reset)
- **Toasts / modals / tabs** accessibles
- API REST sécurisée (Helmet, rate-limit, CORS, JWT signé, mot de passe Pronote chiffré AES-256-GCM)

## Variables d'environnement

| Var              | Description                            | Défaut        |
|------------------|----------------------------------------|---------------|
| `PORT`           | Port d'écoute                          | `3001`        |
| `NODE_ENV`       | `production` / `development`           | `development` |
| `JWT_SECRET`     | Clé de signature des tokens (64+ char) | *obligatoire* |
| `ENCRYPTION_KEY` | Clé AES-256-GCM séparée                | *obligatoire en prod* |
| `CORS_ORIGIN`    | Origines autorisées (CSV)              | même origine en prod |
| `TOKEN_TTL`      | Durée de vie des tokens                | `7d`          |

## Sécurité

- Les mots de passe ne sont **jamais stockés en clair** : ils voyagent chiffrés AES-256-GCM dans le jeton de session (stateless : aucun identifiant stocké côté serveur, un redémarrage ne déconnecte personne)
- Limite actuelle : le navigateur conserve un bearer token dans `localStorage`; le serveur pose aussi un cookie `HttpOnly` ; retirer le token de `localStorage` côté client reste à faire, et la révocation serveur avant expiration (7 j) est impossible en stateless
- Rate-limit sur `/api/auth/login` (20 tentatives / 15 min)
- Helmet (CSP, HSTS, etc.) en production
- CORS configurable, restrictif en production sans allowlist explicite
- URL Pronote validée en HTTPS public pour réduire les risques SSRF
- Aucune dépendance de tracking, aucune télémétrie

## Architecture

```
pronote-plus/
├── index.html              # Shell HTML + splash screen + PWA
├── public/                 # Assets statiques (manifest, icons, fonts)
├── server/
│   ├── index.js            # API Express + Pawnote
│   ├── .env.example        # Template des variables d'env
│   └── package.json
├── src/
│   ├── components/         # Composants UI réutilisables
│   ├── context/            # AppContext (theme, token, user)
│   ├── pages/              # Landing, Login, Dashboard, Timetable, Homeworks, VieScolaire, Messaging, Settings
│   ├── services/           # Client API
│   ├── utils/              # Helpers (grades, format, etc.)
│   ├── App.jsx             # Routing
│   ├── main.jsx            # Entry point
│   └── index.css           # Design system (EDP)
├── tailwind.config.js
├── vite.config.js
├── railway.json
├── nixpacks.toml
└── Procfile
```

## Licence

MIT — fork libre d'inspiration [Ecole Directe Plus](https://github.com/Magic-Fishes/Ecole-Directe-Plus) (EDP), non-affilié à Index Éducation / Pronote.

## Avertissement

Pronote+ est un outil **non-officiel**, développé par un élève pour les élèves. Aucune affiliation avec Index Éducation, Pronote, ou tout autre service mentionné. Utilise-le à tes propres risques.
