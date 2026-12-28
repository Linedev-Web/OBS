# Alertes StreamElements — Latshow et linedev

Deux « Custom widgets » StreamElements, un par marque, selon `docs\CHARTE_LIVE.md` : une alerte à la fois, dans l'ordre
d'arrivée, aucune perdue, tout en français.

**« Sur ma caméra » (en ligne depuis le 2026-12-28 au soir, choix du client et de ses amis)** : une bande de papier se pose sur
sa caméra, « Mika te suit », et son bord ondule avec le bout de lofi de l'alerte. Deux papiers, un nom en Caprasimo, une ligne,
le message s'il y en a un (trois lignes au plus). Ni titre, ni disque, ni autocollant, ni photo : la pochette du matin même
était « trop grosse ».

**Sa place** : un widget ne sait pas dans quelle scène il est. Il dessine toujours la bande au même endroit de sa page
(`..\place.mjs` : centrée, bas à 1000 px, deux fois sa taille pour rester nette) et **chaque scène d'OBS pose et réduit la
page** pour que la bande tombe sur la caméra : `alertes` et `vertical.alertes` de `obs\seances.json`, puis
`node obs/generer.mjs --ecrire --ajouter`, OBS fermé. Elle ne cache pas son visage (un long message peut mordre sur le menton dans Création de jeu) : au-dessus de la caméra en jeu, sur le bas
de l'image ailleurs, sous les petites caméras, sur la bande du chat sans caméra.

**L'onde** : l'énergie de chaque son est mesurée d'avance (`..\onde\enveloppes.py`) et écrite dans `widget.js` ; elle se cale
sur le son qui joue, ou sur l'horloge si le son est coupé. L'alerte tient jusqu'à la fin de son morceau.

| Dossier | Comptes StreamElements | Style |
|---|---|---|
| `latshow\` | Twitch latshow, YouTube Latshow | papier moutarde `#D9A33B`, tomate derrière `#D9583B` |
| `linedev\` | YouTube linedev | papier paille `#D3C894`, tomate derrière |

`node habiller.mjs` écrit `widget.html`, `widget.css` et le bloc `<ondes>` de `widget.js`, et recopie `widget.js` de `latshow\`
dans `linedev\` : **le moteur se modifie dans `latshow\widget.js` seulement**. Puis `node ..\tiktok\generer.mjs`. Après un
nouveau son : `enveloppes.py`, `poser-sons.mjs --ecrire`, `habiller.mjs`.

## Poser un widget dans StreamElements

À faire une fois par compte (StreamElements a un compte par chaîne : Twitch latshow, YouTube Latshow, YouTube linedev).

1. streamelements.com → se connecter avec la chaîne → **Streaming tools → Overlays → New overlay**, résolution **1920 × 1080**.
2. **+ (Add widget) → Static / Custom → Custom widget**.
3. Le widget sélectionné : **Settings → Open editor**. Coller, onglet par onglet, le contenu de :
   `widget.html` → HTML, `widget.css` → CSS, `widget.js` → JS, `fields.json` → FIELDS, `data.json` → DATA. **Done**.
4. Panneau de gauche, **Position, size & style** : position 0 × 0, taille 1920 × 1080 (OBS place ensuite la page, voir plus haut).
5. Panneau de gauche, réglages du widget :
   - **Plateforme de ce compte** : `Twitch` dans l'overlay du compte Twitch latshow, `YouTube` dans celui du compte YouTube
     Latshow (linedev est déjà sur YouTube). « Automatique » lit `channel.provider` s'il est fourni, sinon suppose Twitch.
   - durée minimale d'une alerte, pause entre deux alertes, longueur maximale des messages, minimums
     (dons, bits, raids), son facultatif (vide par défaut), volume, devise (vide = celle du compte).
6. Bouton **« Tester toutes les alertes »** (en haut des réglages) : joue un exemple de chaque alerte de la plateforme. Le
   menu **Emulate** de l'éditeur marche aussi.
7. **Save**. Retirer de l'overlay toute autre « AlertBox » StreamElements, sinon chaque événement s'affiche deux fois.
8. Lien de l'overlay (icône lien / « Copy URL » dans la liste des overlays) → source Navigateur « Alertes » d'OBS, en
   1920 × 1080. Ce lien contient une clé : il ne se partage pas et ne se versionne pas.

Durée : `widgetDuration` (FIELDS, 9 s) est le temps maximal pendant lequel StreamElements retient sa propre file pour ce
widget ; le widget la relâche lui-même à la fin de chaque alerte (`SE_API.resumeQueue`). Si tu passes la durée d'une
alerte au-delà de 8 s, monte aussi `widgetDuration` dans l'onglet FIELDS (champ caché).

## Événements

Gérés :

| Écouteur | Twitch | YouTube |
|---|---|---|
| `follower-latest` | « Pseudo te suit » | — |
| `subscriber-latest` | « Pseudo s'abonne, 3 mois, niveau 2 » + message ; cadeau groupé « Pseudo offre 5 abonnements » (une seule alerte, les cadeaux individuels `isCommunityGift` sont ignorés) ; cadeau simple « Pseudo offre un abonnement à X » | « Pseudo s'abonne à la chaîne » |
| `tip-latest` | « Pseudo t'offre 5 € » + message (dons StreamElements) | idem |
| `cheer-latest` | « Pseudo t'offre 500 bits » + message (Cheer500… retirés) | — |
| `raid-latest` | « Pseudo arrive avec 42 personnes » | — |
| `sponsor-latest` | — | « Pseudo devient membre, 2 mois » ; adhésions offertes (groupées ou à une personne) |
| `superchat-latest` | — | « Pseudo t'offre 10 € » + message |
| `event:skip` | « Passer » depuis le fil d'activité StreamElements : l'alerte en cours se ferme, la suivante arrive | idem |
| `alertService:toggleSound` | coupe / rétablit le son des alertes | idem |
| `widget-button` / `event:test` | bouton « Tester toutes les alertes » | idem |

Ignorés volontairement : `host-latest` (les hosts n'existent plus sur Twitch), `kicks-latest`, Facebook, messages du chat,
points de chaîne, sondages, hype train, objectifs. Non vérifié faute de compte : le montant exact transmis par
StreamElements pour un Super Chat dans une autre devise que celle du compte, et la présence de `channel.provider`
(d'où le réglage explicite de la plateforme à l'étape 5).

## Soutiens du live

Le widget envoie aussi chaque follow, abonnement ou don au service local des soutiens (`obs\soutiens.mjs`,
`http://127.0.0.1:21310`). **Depuis OBS 33, ce relais est refusé** par le navigateur d'OBS (« Local Network Access » : une
page en ligne n'a plus le droit d'appeler 127.0.0.1). Le service lit donc lui-même le fil d'activité de chaque chaîne chez
StreamElements (`obs\streamelements.mjs`, 2026-11-20) et ignore le relais dès qu'il suit une chaîne. Il n'y a rien à changer
dans les widgets en ligne : l'erreur « blocked by CORS policy … `loopback` address space » qui reste dans le journal d'OBS
est sans effet.

## Son sans image

Le 2026-11-20 en live, le follow de 12 h 46 a joué son son sans que l'alerte apparaisse à l'écran (l'enregistrement le
montre). Le widget avait bien démarré, sans erreur. La source « Alertes » était visible, en tête de la scène Jeu, et
chargée depuis l'ouverture d'OBS. C'est un défaut connu d'OBS (obs-studio n° 6111) : une source d'alertes chargée à
l'ouverture peut ne plus afficher d'image. Rechargée à 12 h 55, elle a tout affiché au follow suivant (13 h 23).

Depuis, le service des soutiens recharge chaque source d'overlay StreamElements au début de chaque live
(`rechargerOverlays`, `obs\streamelements.mjs`), et le note dans `obs\soutiens.log`.

Si l'image manque malgré tout :
- en plein live, clic droit sur la source « Alertes » → **Actualiser** ;
- si ça revient, couper l'accélération matérielle des sources navigateur (Paramètres → Avancé → Sources), puis relancer
  OBS. C'est le client qui relance, jamais une session.

## Sécurité des messages

Tout texte venu des spectateurs (pseudo, message de don, Super Chat, bits) est écrit avec `textContent`, jamais
`innerHTML` : un message contenant du HTML ou un `<script>` s'affiche tel quel, rien ne s'exécute (vérifié dans l'aperçu
et par le test). Caractères de contrôle retirés, espaces resserrées, message coupé sur un mot entier (« … »), pseudo coupé
à 25 caractères. Option « Filtrer les grossièretés » : passe le message au filtre de StreamElements (`SE_API.sanitize`),
abandonné au bout de 0,8 s pour ne jamais bloquer la file.

## Polices

Un widget StreamElements ne voit pas les fichiers du PC : les polices viennent de Google Fonts (`@import` en tête de
`widget.css` : Caprasimo et Libre Franklin, les deux marques). C'est la seule exception à la
règle « tout en local » de la charte ; `widget.js` les charge dès l'ouverture du widget (sinon la première alerte
attendrait Google Fonts, texte invisible) ; s'il ne répond pas, le texte s'affiche dans la police système, l'alerte part
quand même. Les pages TikTok, elles, déclarent les polices locales (`overlays\vinyle\polices\`), qui passent avant.

## Sons

14 bouts de lofi (`alertes\sons\composer_sons_lofi.py` → `alertes\sons\lofi\`, hors git). Table type d'alerte → son et
adresses du CDN : `alertes\sons\sons-alertes.json` ; `node poser-sons.mjs --ecrire` les pose dans `fields.json` et `data.json`
des deux marques (sans `--ecrire` : simulation ; rien n'est écrit tant qu'une adresse manque).

## Mettre en ligne

Par l'API StreamElements (`https://api.streamelements.com/kappa/v2`), depuis le tableau de bord ouvert dans le Chrome du client,
jamais par copier-coller. Fait ainsi le 2026-12-28 :

1. **Vérifier d'abord que la version en ligne est gardée** : comparer l'empreinte de son HTML, CSS et JS à celles de git.
2. Sons : `POST /uploads/<canal Twitch>` (champ `file`), une seule médiathèque pour les trois chaînes ; noter les adresses dans
   `sons-alertes.json`, puis `poser-sons.mjs --ecrire`.
3. Pour chaque overlay : `GET /overlays/<canal>/<overlay>`, remplacer `html`, `css`, `js`, `fields` et les seuls réglages changés de
   `fieldData` (la plateforme et le volume restent), `PUT` au même endroit, relire et comparer les empreintes.
4. Chaque chaîne a son propre accès : changer de chaîne par le menu du compte (en haut à droite), puis passer d'Elements à
   Overlays pour que la page appelle l'API avec le bon. Ne jamais afficher ce jeton. Remettre la chaîne Twitch à la fin.
5. Contrôle à l'écran : **Edit**, couper le son de l'éditeur, décocher « Preview live on stream » dans **Emulate**, simuler ;
   puis remettre le son et la case.

## Vérifier sans StreamElements

- Mécanique (file, ordre, aucune perte, « passer », cadeaux groupés, textes, devise, bouton Tester, soutiens, onde calée
  sur le son, pseudo long réduit) : `node test-widget.mjs` (Node 24, sans dépendance) → « widget.js : 7 scénarios OK ».
- Image par image : `apercu.html?plein=latshow&plateforme=twitch` (ou `linedev&plateforme=youtube`) montre la scène seule
  en 1920 × 1080 ; dans la console, `alerte('follower-latest', { name: 'Mika' })` puis `figer(0.62, 'follow')` arrête
  l'image à 0,62 s.
- Rendu : depuis ce dossier, `python -m http.server 8765`, puis `http://localhost:8765/apercu.html` (boutons pour
  déclencher chaque alerte, comme en live) ou `apercu.html?planche=latshow` / `?planche=linedev` (toutes les alertes
  figées sur une planche, fond de jeu ou d'éditeur). La page charge les fichiers du widget tels quels et simule
  `onWidgetLoad` puis `onEventReceived` ; elle contient des messages piégés (`<script>`, `<img onerror>`).
- Captures de contrôle du 2026-10-07 : `_captures\latshow-planche.jpg`, `_captures\linedev-planche.jpg`,
  `_captures\latshow-don-taille-reelle.jpg`.

## Documentation lue (2026-10-07)

- https://docs.streamelements.com/overlays/custom-widget-events — structure de `onEventReceived` (`listener`, `event`),
  liste des écouteurs, champs `gifted`, `sender`, `bulkGifted`, `isCommunityGift`, `playedAsCommunityGift`, `onWidgetLoad`.
- https://docs.streamelements.com/overlays/custom-widget — format de FIELDS (types `text`, `number`, `slider`, `checkbox`,
  `dropdown`, `sound-input`, `button`, `hidden`…), `widgetName` / `widgetAuthor` / `widgetDuration`, `SE_API.sanitize`,
  `SE_API.resumeQueue`.
- https://docs.streamelements.com/overlays/events — écouteurs par plateforme : YouTube `subscriber-latest`,
  `sponsor-latest` (membres), `superchat-latest`.
- https://github.com/StreamElements/widgets/blob/master/docs/CustomWidgetEvents.md — `amount` = nombre de mois d'un
  abonnement, sémantique des cadeaux groupés, bouton `widget-button`.
