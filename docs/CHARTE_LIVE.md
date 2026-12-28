# Charte des lives — règles de style communes

Tout ce qui s'affiche pendant un live suit ces règles : overlays, alertes, transition, chat, bannières, panneaux, story
Instagram du cockpit.

## L'habillage « vinyle » (depuis le 2026-12-28)

Le client, sur le style « papa » d'avant : « ça fait trop IA, soit les typo, les couleurs ». Il veut « un style vinyle, ancien,
en mode détente, relax, ASMR ». Il a dit oui à la proposition le jour même. **La moustache a été retirée partout, à sa demande :
ne plus la proposer.** Retour en arrière possible : tag git `avant-vinyle`.

- **Images** : de vraies vidéos de platines et une vieille radio, plein cadre, sans voile. Jamais d'image générée.
- **Lettres** : Caprasimo (les grosses lettres rondes des pochettes des années 70) pour les titres, Libre Franklin pour le reste.
- **Objets** : le chat est écrit à l'encre sur l'obi (la bande de papier des disques japonais), en jeu la caméra
  a une carte légère, on voit le jeu à travers (« ça fait quand même un gros bloc », 2026-12-28 : ni disque, ni carton plein),
  les soutiens sont écrits dessus, et une alerte est une bande de papier posée sur la caméra. Pas de disque dans les pubs non plus.
- **Mouvement** : le disque tourne à 33 tours. Rien ne rebondit.
- **Le silence** : au démarrage et en pause, rien que la musique (ni micro, ni Discord).

## Interdits (ce qui fait « généré »)

- **Effets** :
  - néon, halos lumineux, flous de verre ;
  - particules, étincelles, emoji, icônes décoratives en série ;
  - un dégradé partout (le voile qui rend le texte lisible sur une photo est le seul permis).
- **Langue** : des textes génériques en anglais (« Starting soon », « BRB »). Tout est en français, dans la voix du client, au tutoiement.
- **Animations** : celles qui rebondissent ou tournent. Le mouvement est rare, lent et utile (fondu, glissement court).
  Deux exceptions :
  - **les alertes** : petites et simples (2026-12-28, le client et ses amis) ; le bord de la bande ondule avec le bout de lofi.
    Rien d'autre ne bouge, et elle ne cache jamais son visage ;
  - **la transition de scène** : « Le disque », 1,5 s.
- **Hiérarchie** : plus de deux tailles de titre par écran, ou plus d'une couleur d'accent par écran.
- **Formes à côté du texte** : aucune forme décorative à côté, devant, après ou sous un texte. Ni trait (2026-10-07 : « ça
  fait IA, les traits, tout le monde en a »), ni point, ni losange, ni pastille de couleur (2026-10-09 : « on vire tout
  ça, j'en veux plus de pastille »). La hiérarchie vient de la taille, de la graisse, de la couleur du texte et de
  l'espace. Restent permis :
  - les lignes de structure (bord d'un cadre, séparation de zones) ;
  - une barre d'avancée continue (cours dev) ;
  - le logo d'une plateforme devant un pseudo, quand il informe (soutiens du live).
- **La mise en page « style Claude »** (refusée le 2026-11-06) :
  - fausse gouttière de numéros de ligne ;
  - étiquettes numérotées en petites capitales ;
  - barre de progression segmentée ;
  - code posé dans des cartes.

## Trois palettes, une famille

La palette vient de la séance (`data-seance`, posé par `overlays/commun/scene.js`). Papier `#F3E9D7`, encre `#1B1510` et tomate
`#D9583B` sont communs.

| Séance | Carton des pochettes | Seconde encre |
|---|---|---|
| gaming et montage | pétrole `#17474A` | moutarde `#D9A33B` |
| dev | olive `#3C4A2B` | paille `#D3C894` |
| roblox | aubergine | rose |

- **Jetons et composants** : `overlays/vinyle/vinyle.css` et `vinyle.js`. `overlays/latshow/banniere-jeu.css` garde les couleurs
  propres à chaque jeu.
- **Polices** : locales et OFL, dans `overlays/vinyle/polices/` (celles d'avant restent dans `overlays/commun/polices/`).
- **Story Instagram du live** (2026-12-28) : dessinée par le cockpit (`Pilotage/src/lib/image-annonce.tsx`) avec les fichiers que
  fabrique `overlays/vinyle/medias/story.py` : la platine de l'écran Démarrage, la bande de papier de chaque séance, Libre
  Franklin en graisses fixes. Une couleur ou l'image de Démarrage change : relancer ce programme.
- **Cadres** : la caméra et les captures sont posées par OBS au-dessus de la page, aux positions de `obs/seances.json`
  (`cadres`), inchangées. La page dessine la pochette autour.

## Les petits plus (validés le 2026-11-08)

- **Le conseil du papa** : sur les pauses, un vrai conseil change toutes les 20 s (listes dans `papa.js`, une par séance).
- **Le compteur de cafés** : chaque affichage de la pause compte un café de la soirée (stockage local de la page).
- **La pause enfant** :
  - le titre à l'écran est « Pause papa » ;
  - un petit mot dit où il en est, envoyé par le dossier « Pause enfant » du Stream Deck (`obs/jeu.mjs`, `/papa/enfant`) ;
  - « mission papa en cours » par défaut.
- **L'heure du coucher** : « Jusqu'à 23 h environ. Après, dodo. » au démarrage, si la page Live du cockpit donne une heure
  (`coucher` dans `overlays/live.js`).

## Sons

- **Musique des écrans d'attente** : ses lofi de Montage avec un léger craquement de disque (`musique/lofi.py`). Les plus doux
  pour la pause bébé, les plus vivants pour le démarrage.
- **Alertes** : un petit bout de lofi, « cool, en mode chill » (`alertes/sons/composer_sons_lofi.py`), sans coup de basse
  (2026-10-16 : « ça casse les oreilles »).

## Technique

- Overlays : HTML locaux, maquette 1920 × 1080 (1080 × 1920 en vertical) mise à l'échelle par `overlays/commun/scene.js`
  (source OBS en 2560 × 1440).
- Polices en local, aucune ressource en ligne : un live ne doit pas dépendre d'un CDN. Seuls les widgets StreamElements et
  le chat, déjà en ligne, chargent Google Fonts.
- Textes du jour (jeu, sujet du cours, étape, prochain live, heure du coucher) : `overlays/live.js`, relu toutes les 2 s.
- Positions des caméras, captures et chats : `obs/seances.json` (`cadres`), seule source de vérité.
