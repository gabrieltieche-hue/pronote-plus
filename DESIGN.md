# Pronote+ — Design V2 Apple (16/12/2026)

## Verdict V1 et direction V2

La V1 « carnet d'école » (papier crème, encre, surligneur jaune) a été
**rejetée par Gabriel** : « UI moyenne, je suis pas fan des couleurs, de la
DA pas ouf. Parfois trop de texte. Use apple design please. » Le skill
apple-design nomme d'ailleurs ce piège : le template « warm cream + serif +
terracotta ».

**V2 : une app iOS/iPadOS native dans le navigateur.** Fonds système,
listes groupées, large titles, un seul accent bleu, glass uniquement sur la
couche flottante, texte coupé d'environ un tiers. Familiarité plateforme
d'abord ; l'identité vit dans le contenu, pas dans des contrôles réinventés
(`design-principles.md`, principes Familiarity / Simplicity / Craft).

**Signature unique** : la courbe de moyenne vivante façon Santé
(`charts.md`, `charting-data.md`) — tout le reste est calme.

## Tokens (light / dark, contrastes calculés)

Valeurs sémantiques Apple (`color.md › Specifications`), hex du skill
apple-design (`references/tokens.md`, source classée, pas les valeurs
publiées par Apple). Contrastes WCAG calculés, tous ≥ 4,5:1
(`accessibility.md › Vision` : 4,5:1 jusqu'à 17 pt, 3:1 au-delà ; on tient
4,5:1 partout).

| Rôle | Light | Dark | Contraste |
| --- | --- | --- | --- |
| Fond groupé | `#F2F2F7` | `#000000` | — |
| Cellule / carte | `#FFFFFF` | `#1C1C1E` | — |
| Label | `#000000` | `#FFFFFF` | 21,0 / 17,0 sur cellule |
| Label secondaire | `#636366` | `#AEAEB2` | 5,99 / 7,69 sur cellule |
| Accent texte | `#0062CE` | `#3F9EFF` | 5,77 / 6,11 sur cellule |
| Accent rempli (bouton) | `#0071EC` | `#0974DF` | blanc dessus : 4,59 / 4,59 |
| Vert / rouge / orange | `#18763C` / `#C82018` / `#B06000` | `#30D158` / `#FF6961` / `#FF9F0A` | ≥ 4,65 / ≥ 6,03 sur cellule |

- **Typo système** (`typography.md › Using system fonts` : ne pas embarquer
  de police système) : `-apple-system, BlinkMacSystemFont, "SF Pro Text",
  "Segoe UI", Roboto…`. Plus aucune police Google chargée. Large title
  34, Title 28/22/20, Body 15–17, Footnote 13, Caption 11 minimum
  (`typography.md › Ensuring legibility`). Chiffres tabulaires pour
  notes et heures.
- **Rayons** 10/14/20/24, marges 16–20 (suggestion du skill, Apple ne
  publie pas d'échelle).
- **Motion** 0,15–0,3 s, `cubic-bezier(0.32, 0.72, 0, 1)` ;
  `prefers-reduced-motion`, `prefers-reduced-transparency` et
  `prefers-contrast` respectés (`accessibility.md`, `materials.md`).

## Décisions par convention HIG

- **Navigation** : tab bar flottante translucide sur mobile, labels d'un
  mot, jamais cachée (`tab-bars.md › Best practices`) ; sidebar matériau
  translucide en tablette/desktop, rail d'icônes 921–1180 px pour la
  Lenovo Tab (`sidebars.md`, `designing-for-ipados.md`). Limite honnête :
  6 onglets mobiles (Accueil, Notes, EDT, Devoirs, Vie sco, Messages),
  au-dessus du « few tabs » HIG — les fusionner changerait l'IA produit,
  à trancher par Gabriel.
- **Glass** : tab bar, sidebar et bannière démo uniquement, jamais dans le
  contenu (`materials.md › Liquid Glass`). Le kit WebGL liquid-glass n'est
  pas installé : il exige React 19 + Tailwind 4, la stack est React 18 +
  Tailwind 3, et la performance tablette prime.
- **Listes groupées** inset, séparateurs hairline, chevrons
  (`lists-and-tables.md`) pour réglages, devoirs, messages, vie scolaire.
- **Boutons** filled / tinted / plain, un prominent par vue
  (`buttons.md › Style`) ; **segmented controls** pour les filtres
  (`segmented-controls.md`) ; **search field** gris arrondi
  (`search-fields.md`) ; **switch** iOS vert (`toggles.md`).
- **Dark mode** complet, défaut = système (`dark-mode.md › Best
  practices`), réglage Système/Sombre/Clair conservé dans Paramètres.
- **Écriture** (`writing.md`) : labels qui disent ce qui se passe, pas de
  remplissage, erreurs = quoi + comment réparer, vide = prochaine action.

## Moins de texte (mesuré, mots visibles desktop, démo)

| Écran | V1 | V2 | Δ |
| --- | ---: | ---: | ---: |
| Landing | 376 | 67 | −82 % |
| Login | ~220 | 69 | −69 % |
| Accueil | 447 | 270 | −40 % |
| Notes | 548 | 408 | −26 % |
| Devoirs | 260 | 231 | −11 % |
| Emploi du temps | 335 | 295 | −12 % |
| Messages | 209 | 198 | −5 % |
| Vie scolaire | 83 | 61 | −27 % |
| Recherche | 101 | 53 | −48 % |
| Paramètres | 181 | 103 | −43 % |
| **Total** | **2 760** | **1 755** | **−36 %** |

Les écrans de données (notes, EDT, messages) bougent peu en mots parce
que l'essentiel y est de la donnée, pas du texte d'interface ; le détail
long passe en divulgation progressive (`<details>`).

## Écrans

- **Accueil** : large title, prochain cours façon widget, Demain, veille
  de DS, charge, trous communs prototype étiqueté, dernières notes.
- **Notes** : synthèse, courbe moyenne vivante (signature), impacts,
  simulateur d'objectif, carte partageable noir/bleu/vert.
- **Landing** : titre énorme, une phrase, deux boutons, capture réelle,
  quatre bénéfices courts. Aucune fonction inventée.
- **Login** : carte épurée, segmented Élève/Parent, limite ENT en une
  ligne + aide repliable honnête.

## Preuves

Tests 49/49, build vert. Captures 10 écrans × desktop 1440 / tablette
1180×820 / mobile 390, light + dark (dashboard, notes, landing),
inspectées une par une. Le commit V2 poussé sur `main` déploie en
production (Vercel) : ne livrer que du vert vérifié.

## À valider par Gabriel

1. Le niveau visuel sur sa Lenovo Tab K11 (rail tablette, glass).
2. Les 6 onglets mobiles vs fusion HIG.
3. La promo élèves seulement après sa validation design.
