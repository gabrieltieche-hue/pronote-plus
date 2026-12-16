# Pronote+ — Refonte UI/UX (16/12/2026)

## Direction : « carnet d'école »

Pronote+ est un outil quotidien d'élève, pas un dashboard SaaS ni une landing
marketing. La refonte part donc du cahier : **papier crème, encre bleu stylo,
surligneur jaune réservé à aujourd'hui et à l'urgent, marge rouge** (le filet
rouge à gauche de la sidebar et du bloc « Aujourd'hui »). Un élève doit lire
son prochain cours, ses devoirs urgents et ses dernières notes en 3 secondes.

Ce qui a été supprimé parce que c'était du remplissage : les cartes héros en
tête de chaque page, les 4 cartes de stats identiques, les textes méta qui
décrivent la page (« La page distingue clairement… »), les « Raccourcis »
du dashboard, les emojis (👋 🎒), le dégradé doré sur les titres, les halos
radiaux, le faux mockup de la landing.

## Système

- **Tokens** (`src/index.css`, variables) : papier `#F9F6EE`, surface
  `#FFFDF7`, encre texte `#161D2A`, bleu stylo `#1D4EC8` (clair) /
  `#82A8FF` (sombre), surligneur `#FFD640`, encre sidebar `#111827`.
  Thème sombre : bleu nuit `#0C1019`, jamais noir pur.
- **Typo** : Bricolage Grotesque (titres, chiffres héros) + Instrument Sans
  (texte). Chiffres tabulaires partout où on compare (notes, heures).
- **Composants** (`src/refonte.css`, chargé après `index.css`) : sidebar
  encre avec marqueur surligneur sur l'écran actif, header en une ligne
  (salut + date, pas une carte), en-têtes de page secs, stats en bandeau
  de chiffres séparés par des filets, fenêtres papier à bord fin, boutons
  bleu stylo, cases devoirs 28px avec cible tactile 44px, tabbar mobile
  encre flottante, rail d'icônes en tablette (921–1180px, cas Lenovo Tab).
- **Accessibilité** : contrastes AA visés sur texte courant, focus visibles
  bleu stylo, cibles ≥ 44px, `prefers-reduced-motion` et préférence
  « réduire les animations » respectés, hiérarchie h1/h2 par écran.
- **Mouvement** : une seule entrée sobre (fondu + 6px), transitions
  d'état courtes. Pas d'animation décorative.

## Décisions UX par écran

- **Accueil** : aujourd'hui d'abord. Bloc encre « Aujourd'hui » avec le
  prochain cours en très gros (heure, matière, prof, salle), timeline du
  jour (passés atténués), bandeau surligneur uniquement s'il y a du vrai
  urgent (devoir pour demain, message non lu, cours annulé). Puis
  dernières notes + cahier de texte. Plus de raccourcis de remplissage.
- **Notes** : une seule synthèse (moyenne, classe, écart), matières
  lisibles, détail et simulateur conservés. Fini la synthèse en double.
- **Devoirs** : retard / aujourd'hui / demain d'abord, cochage évident.
- **Emploi du temps** : semaine complète, aujourd'hui surligné, ligne
  « maintenant » rouge, navigation semaine claire.
- **Messagerie** : non-lus visibles, bulles encre/bleu, compositeur net.
- **Vie scolaire** : faits, sans dramatisation.
- **Réglages** : groupes clairs, toggles libellés simplement.
- **Landing** : produit réel — capture réelle de l'app, titre concret avec
  un mot surligné, points numérotés éditoriaux, aucune fonction inventée.
- **Login** : panneau encre + formulaire net, Élève/Parent en icônes SVG,
  aide URL, erreurs `role=alert`, démo en secondaire.

## Skills design appliqués (synthèse)

Pris : *no-slop-design* (chaque choix doit être décidé, pas subi ;
registre R2 composé pour l'app, R1 utilitaire dans les écrans de travail),
*frontend-design* + *taste-skill* (ancre visuelle unique : le carnet ;
typographie porteuse d'identité), *impeccable* (hiérarchie, densité,
scanabilité), *ui-ux-pro-max* (cibles tactiles, états, accessibilité),
*one_shot_visual_delivery_gate* + *target_device_startup_gate* (captures
inspectées aux 3 viewports dont tablette 1180×820, itération avant
livraison), *webapp-testing* (parcours vérifiés au navigateur),
*apex -axv* (analyse → plan → exécution → review adversariale → preuve
runtime).
Rejetés pour ce produit : *liquid-glass* (glassmorphism gratuit sur un
outil scolaire quotidien = slop), *motionsites-web-builder* et
*scrolltide-ai-studio* (motion marketing/scroll-telling inadaptés à une
app qu'on ouvre 10 fois par jour ; seule la sobriété de leurs transitions
d'état est gardée).

## À valider par Gabriel

1. Le niveau visuel sur sa Lenovo Tab K11 (rail d'icônes tablette).
2. La formulation du titre de la landing.
3. L'intégration dans le repo principal puis le push GitHub — rien n'est
   publié sans son feu vert sur le contenu exact.

## Fonctions « que Pronote ne fera jamais » (16/12/2026)

Réelles, branchées sur les données de l'élève (démo incluse) :
- **Demain en 10 secondes** (accueil) : premier cours, à rendre, contrôles
  repérés, annulations, affaires à prendre (suggestions déduites des
  matières, étiquetées comme telles).
- **Moyenne vivante** (Notes) : courbe recalculée note par note, impact
  signé de chaque note en points, explication des baisses, simulateur
  d'objectif inversé à curseur (« je veux 15 → il me faut combien ? »).
  La courbe est une moyenne plate pondérée recalculée : elle peut différer
  légèrement de la moyenne officielle Pronote, c'est écrit dans l'UI.
- **Carte partageable** story 1080×1920 générée sur l'appareil (canvas) :
  moyenne, évolution datée, courbe, lien démo. Aucune note détaillée,
  aucun nom, aucune matière. Pas de faux QR.
- **Jauge de charge** hebdomadaire au calcul transparent + **veille de DS**
  (compte à rebours, Pomodoro 25 min) quand un contrôle est repéré ≤ 3 j.
- **Recherche en langage élève** (« salle physique », « DS maths »,
  « devoirs demain ») avec réponse directe calculée des données.
- **Hors-ligne** : service worker coquille uniquement, jamais de données
  élève en cache ; PWA installable.

Prototype étiqueté comme tel : **trous communs** avec un pote fictif
(Nino) en démo. Vrai partage = opt-in, consentement des deux, emploi du
temps seulement, jamais de notes. Aucun classement entre élèves, jamais.

## Hébergement préparé (pas déployé)

Sessions serveur stateless (identifiants chiffrés AES-256-GCM dans le
jeton, cookie HttpOnly + Bearer compatible, deviceUUID unique par élève) :
un redémarrage ou un spin-down ne déconnecte plus personne. `render.yaml`
prêt pour Render Free (secrets générés, aucun en dur) ; déploiement
public uniquement après feu vert de Gabriel sur le service et le lien.
Limites assumées et affichées : ENT non supportés nativement par Pawnote
(dit dès la page de connexion), révocation serveur impossible avant
expiration du jeton (7 j), token encore en localStorage côté client.
