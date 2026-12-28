'use strict';
// Alertes sur mesure (Latshow / linedev) — widget personnalisé StreamElements.
// Même fichier pour les deux marques : seuls widget.html, widget.css et les valeurs par défaut de fields.json changent.
// « Sur ma caméra » (choix du client, 2026-12-28) : une bande de papier se pose sur la caméra, « Mika te suit », et son bord
// ondule avec la musique de l'alerte. L'endroit : alertes/place.mjs (OBS pose la page sur la caméra de chaque scène).
// Une alerte à la fois, dans l'ordre d'arrivée, aucune perdue. Tout texte venu des spectateurs passe par textContent :
// jamais d'innerHTML, donc aucun HTML ni script injecté ne peut s'exécuter.

const SORTIE_MS = 400;          // la bande se referme
const SON_DELAI_MS = 350;       // le son part juste après la bande : sa note forte tombe vers 0,48 s
const QUEUE_S = 0.75;           // ce que l'alerte tient après la fin de son morceau
const ANONYME = 'Quelqu’un';
// Polices chargées dès l'ouverture : sinon la première alerte attend Google Fonts, texte invisible (display=block).
const POLICES = ['400 29px "Caprasimo"', '500 21px "Libre Franklin"', '600 22px "Libre Franklin"'];
const PSEUDO_MAX = 25;          // caractères ; au-delà, coupé avec « … »
const FILTRE_DELAI_MS = 800;    // le filtre de grossièretés de StreamElements ne doit jamais bloquer la file
const CHEERMOTES = /(^|\s)(cheer|biblethump|cheerwhal|corgo|uni|showlove|party|seemsgood|pride|kappa|frankerz|heyguys|dansgame|elegiggle|trihard|kreygasm|4head|swiftrage|notlikethis|failfish|vohiyo|pjsalt|mrdestructoid|bday|ripcheer|shamrock|streamlabs|muxy|doodlecheer|anon)\d+(?=\s|$)/gi;
const NIVEAUX = { 2000: 'niveau 2', 3000: 'niveau 3', prime: 'Prime' };

let reglages = {};
let devise = 'EUR';
let plateforme = 'twitch';
let sonCoupe = false;
const file = [];
let enCours = null;

const $ = (id) => document.getElementById(id);

window.addEventListener('onWidgetLoad', (obj) => {
  const d = (obj && obj.detail) || {};
  reglages = d.fieldData || {};
  if (d.currency && d.currency.code) devise = String(d.currency.code).toUpperCase();
  if (reglages.devise && String(reglages.devise).trim()) devise = String(reglages.devise).trim().toUpperCase();
  plateforme = choisirPlateforme(reglages.plateforme, d.channel);
  prechargerPolices();
  envoyerSession(d.session);
});

function prechargerPolices() {
  if (!document.fonts || typeof document.fonts.load !== 'function') return;
  for (const police of POLICES) document.fonts.load(police).catch(() => {});
}

window.addEventListener('onEventReceived', (obj) => {
  const d = (obj && obj.detail) || {};
  const ecouteur = d.listener;
  const evt = d.event || {};
  if (ecouteur === 'event:skip') return passer();
  if (ecouteur === 'alertService:toggleSound') { sonCoupe = !sonCoupe; return; }
  if (estBoutonTester(ecouteur, evt)) return demonstration();
  if (!evt.isTest) relayerSoutien(ecouteur, evt);
  const alerte = construire(ecouteur, evt);
  if (!alerte) return;
  alerte.cle = cleDe(ecouteur, alerte);
  file.push(alerte);
  suivant();
});

function estBoutonTester(ecouteur, evt) {
  const champ = evt.field || (evt.data && evt.data.field);
  if (ecouteur === 'widget-button') return champ === 'tester';
  return ecouteur === 'event:test' && evt.listener === 'widget-button' && champ === 'tester';
}

function choisirPlateforme(champ, canal) {
  if (champ === 'twitch' || champ === 'youtube') return champ;
  const fournisseur = canal && (canal.provider || canal.platform);
  return fournisseur === 'youtube' ? 'youtube' : 'twitch';
}

// ---------- Réglages ----------

function actif(cle) { return reglages[cle] !== false && reglages[cle] !== 'false'; }

function nombre(cle, defaut) {
  const n = Number(reglages[cle]);
  return Number.isFinite(n) ? n : defaut;
}

// ---------- Textes ----------

function pseudo(brut) {
  const s = String(brut == null ? '' : brut).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!s) return '';
  return s.length > PSEUDO_MAX ? `${s.slice(0, PSEUDO_MAX - 1)}…` : s;
}

function nettoyerMessage(brut, retirerCheermotes) {
  let s = String(brut == null ? '' : brut).replace(/[\u0000-\u001f\u007f]/g, ' ');
  if (retirerCheermotes) s = s.replace(CHEERMOTES, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  const max = Math.max(0, Math.round(nombre('messageMax', 140)));
  if (!max) return '';
  if (s.length <= max) return s;
  const coupe = s.slice(0, max);
  const espace = coupe.lastIndexOf(' ');
  return `${(espace > max * 0.6 ? coupe.slice(0, espace) : coupe).replace(/[\s,.;:!?-]+$/, '')}…`;
}

function argent(montant) {
  try {
    // « 5 € », mais « 4,50 € »
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: devise || 'EUR', minimumFractionDigits: Number.isInteger(montant) ? 0 : 2, maximumFractionDigits: 2 }).format(montant);
  } catch {
    return `${montant.toFixed(2).replace('.', ',')} ${devise || '€'}`;
  }
}

function entier(n) { return new Intl.NumberFormat('fr-FR').format(n); }

function mois(n) { return n > 1 ? `, ${n} mois` : ''; }

// ---------- Événement → alerte ----------

function construire(ecouteur, e) {
  const nom = pseudo(e.displayName || e.name) || ANONYME;
  const montant = Number(e.amount) || 0;
  switch (ecouteur) {
    case 'follower-latest':
      if (!actif('afficherFollow')) return null;
      return { type: 'Follow', nom, detail: 'te suit' };
    case 'subscriber-latest':
      return plateforme === 'youtube' ? abonneYoutube(nom) : abonnementTwitch(e, nom, montant);
    case 'tip-latest':
      if (!actif('afficherDon') || montant < nombre('donMin', 0)) return null;
      return { type: 'Don', nom, detail: `t’offre ${argent(montant)}`, message: nettoyerMessage(e.message, false) };
    case 'cheer-latest':
      if (!actif('afficherBits') || montant < nombre('bitsMin', 1)) return null;
      return { type: 'Bits', nom, detail: `t’offre ${entier(montant)} bits`, message: nettoyerMessage(e.message, true) };
    case 'raid-latest':
      if (!actif('afficherRaid') || montant < nombre('raidMin', 1)) return null;
      return { type: 'Raid', nom, detail: raid(montant) };
    case 'sponsor-latest':
      return membreYoutube(e, nom, montant);
    case 'superchat-latest':
      if (!actif('afficherSuperchat')) return null;
      return { type: 'Super Chat', nom, detail: `t’offre ${argent(montant)}`, message: nettoyerMessage(e.message, false) };
    default:
      return null;
  }
}

// Type d'alerte (donc son morceau) à partir de l'écouteur StreamElements et de l'alerte construite.
function cleDe(ecouteur, alerte) {
  switch (ecouteur) {
    case 'follower-latest': return 'follow';
    case 'subscriber-latest':
      if (plateforme === 'youtube') return 'abonne';
      if (/offert/i.test(alerte.type)) return 'gift';
      return /mois/.test(alerte.detail) ? 'resub' : 'sub';
    case 'tip-latest': return 'tip';
    case 'cheer-latest': return 'cheer';
    case 'raid-latest': return 'raid';
    case 'sponsor-latest': return /offerte/i.test(alerte.type) ? 'gift' : 'membre';
    case 'superchat-latest': return 'superchat';
    default: return 'follow';
  }
}

// ---------- Soutiens du live (obs/soutiens.mjs) ----------
// Chaque follow, abonnement ou don part aussi vers le service local des soutiens (lancé par OBS), qui en fait la liste
// du live : bandeau au-dessus de la caméra, bandeau vertical, écrans de fin. S'il ne répond pas, l'alerte n'en souffre pas.

const SOUTIENS = 'http://127.0.0.1:21310/soutien';

function envoyerSoutien(message) {
  try {
    fetch(SOUTIENS, { method: 'POST', mode: 'cors', keepalive: true, headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(message) }).catch(() => {});
  } catch { /* hors d'OBS (aperçu, test) : rien à envoyer */ }
}

// Qui soutient : l'abonné YouTube est l'équivalent du follow ; un abonnement offert compte pour celui qui l'offre.
function soutienDe(ecouteur, e) {
  const nom = pseudo(e.displayName || e.name);
  const offreur = pseudo(e.sender);
  const montant = Number(e.amount) || 0;
  switch (ecouteur) {
    case 'follower-latest': return { genre: 'follow', nom };
    case 'subscriber-latest':
      if (plateforme === 'youtube') return { genre: 'follow', nom };
      return { genre: 'abonnement', nom: (e.gifted || e.bulkGifted) && offreur ? offreur : nom };
    case 'sponsor-latest': return { genre: 'abonnement', nom: e.gifted && offreur ? offreur : nom };
    case 'tip-latest':
    case 'superchat-latest': return { genre: 'don', nom, montant, devise };
    case 'cheer-latest': return { genre: 'don', nom, montant, devise: 'BITS' };
    default: return null;
  }
}

function relayerSoutien(ecouteur, e) {
  const s = soutienDe(ecouteur, e);
  if (s && s.nom) envoyerSoutien({ type: 'soutien', plateforme, ...s });
}

// Au chargement : ce qui s'est passé depuis le début de la session StreamElements (le service garde ce qui date du live).
const RECENTS = [['follower-recent', 'follower-latest'], ['subscriber-recent', 'subscriber-latest'], ['tip-recent', 'tip-latest'],
  ['cheer-recent', 'cheer-latest'], ['sponsor-recent', 'sponsor-latest'], ['superchat-recent', 'superchat-latest']];
function envoyerSession(session) {
  const donnees = (session && session.data) || {};
  const liste = [];
  for (const [cle, ecouteur] of RECENTS) {
    for (const e of Array.isArray(donnees[cle]) ? donnees[cle] : []) {
      const s = soutienDe(ecouteur, e || {});
      if (s && s.nom) liste.push({ ...s, plateforme, quand: e.createdAt });
    }
  }
  if (liste.length) envoyerSoutien({ type: 'session', plateforme, liste });
}

function abonneYoutube(nom) {
  if (!actif('afficherAbonneYoutube')) return null;
  return { type: 'Abonné', nom, detail: 's’abonne à la chaîne' };
}

function abonnementTwitch(e, nom, montant) {
  if (!actif('afficherSub')) return null;
  if (e.isCommunityGift || e.playedAsCommunityGift) return null; // déjà annoncé par le cadeau groupé
  if (e.bulkGifted) {
    const offrant = pseudo(e.sender || e.name) || ANONYME;
    return { type: 'Abonnements offerts', nom: offrant, detail: montant > 1 ? `offre ${entier(montant)} abonnements` : 'offre un abonnement' };
  }
  if (e.gifted) {
    const offrant = pseudo(e.sender) || ANONYME;
    return { type: 'Abonnement offert', nom: offrant, detail: `offre un abonnement à ${nom}` };
  }
  const niveau = NIVEAUX[String(e.tier)] ? `, ${NIVEAUX[String(e.tier)]}` : '';
  return { type: 'Abonnement', nom, detail: `s’abonne${mois(montant)}${niveau}`, message: nettoyerMessage(e.message, false) };
}

function membreYoutube(e, nom, montant) {
  if (!actif('afficherMembre')) return null;
  if (e.isCommunityGift || e.playedAsCommunityGift) return null;
  if (e.bulkGifted) {
    const offrant = pseudo(e.sender || e.name) || ANONYME;
    return { type: 'Adhésions offertes', nom: offrant, detail: montant > 1 ? `offre ${entier(montant)} adhésions` : 'offre une adhésion' };
  }
  if (e.gifted) {
    const offrant = pseudo(e.sender) || ANONYME;
    return { type: 'Adhésion offerte', nom: offrant, detail: `offre une adhésion à ${nom}` };
  }
  return { type: 'Membre', nom, detail: `devient membre${mois(montant)}`, message: nettoyerMessage(e.message, false) };
}

function raid(n) {
  if (n > 1) return `arrive avec ${entier(n)} personnes`;
  if (n === 1) return 'arrive avec 1 personne';
  return 'arrive en raid';
}

// ---------- File d'attente ----------

async function suivant() {
  if (enCours || !file.length) return;
  enCours = { passer: null };
  const alerte = file.shift();
  try {
    if (alerte.message && actif('filtrer')) alerte.message = await filtrer(alerte.message);
    await afficher(alerte);
  } catch (erreur) {
    console.error('[alertes]', erreur);
  } finally {
    enCours = null;
    if (typeof SE_API !== 'undefined' && SE_API.resumeQueue) {
      try { SE_API.resumeQueue(); } catch (erreur) { console.error('[alertes] resumeQueue', erreur); }
    }
    setTimeout(suivant, Math.max(0, nombre('entre', 0.6)) * 1000);
  }
}

function filtrer(message) {
  if (typeof SE_API === 'undefined' || !SE_API.sanitize) return Promise.resolve(message);
  const delai = new Promise((ok) => setTimeout(() => ok(message), FILTRE_DELAI_MS));
  const filtre = SE_API.sanitize({ message })
    .then((r) => (r && r.result && typeof r.result.message === 'string' ? r.result.message : message))
    .catch(() => message);
  return Promise.race([filtre, delai]);
}

/** Durée à l'écran : le morceau et sa queue, au moins le réglage « duree », et le temps de lire le message. */
function dureeDe(alerte) {
  const morceau = mesuresDe(alerte.cle);
  const lire = alerte.message ? 2.6 + alerte.message.length * 0.055 : 0;
  return Math.max(2, nombre('duree', 4), morceau ? morceau.d + QUEUE_S : 0, lire);
}

function afficher(alerte) {
  return new Promise((fin) => {
    const carte = $('alerte');
    remplir(alerte);
    carte.hidden = false;
    ajuster();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(ajuster); // première alerte : la police arrive juste après
    const debut = performance.now();
    const ecoule = () => (performance.now() - debut) / 1000;
    const vie = { duree: dureeDe(alerte), son: null, fini: false };
    const animer = () => {
      if (vie.fini) return;
      const t = ecoule();
      dessiner(alerte.cle, t, vie.duree, tempsDuSon(vie.son, t));
      requestAnimationFrame(animer);
    };
    animer();
    const son = setTimeout(() => { vie.son = jouerSon(alerte.cle); }, SON_DELAI_MS);
    let sortie = false;
    const terminer = () => {
      if (sortie) return;
      sortie = true;
      clearTimeout(minuteur);
      clearTimeout(son);
      vie.duree = ecoule() + SORTIE_MS / 1000;
      setTimeout(() => {
        vie.fini = true;
        carte.hidden = true;
        fin();
      }, SORTIE_MS);
    };
    const minuteur = setTimeout(terminer, vie.duree * 1000 - SORTIE_MS);
    enCours.passer = terminer;
  });
}

function passer() {
  if (enCours && enCours.passer) enCours.passer();
}

function remplir(alerte) {
  $('pseudo').textContent = alerte.nom;
  $('detail').textContent = alerte.detail || '';
  $('message').textContent = alerte.message || '';
  $('message').hidden = !alerte.message;
}

// Un pseudo long est écrit un peu plus petit, pour tenir dans la largeur de la caméra (le détail passe alors à la ligne).
function ajuster() {
  const nom = $('pseudo');
  nom.style.fontSize = '';
  const place = $('mots').clientWidth;
  const largeur = nom.scrollWidth;
  if (place > 0 && largeur > place) nom.style.fontSize = `${Math.max(NOM_MIN, Math.floor((NOM_PX * place) / largeur))}px`;
}

// ---------- L'onde ----------
// Le bord de la bande suit le morceau de l'alerte. Son énergie (grave, médium, aigu, 30 mesures par seconde) est calculée
// d'avance par alertes/onde/enveloppes.py : un widget StreamElements n'a pas toujours le droit d'analyser un son qu'il joue.

const BANDE_L = 396;            // largeur dessinée (widget.css, .alerte)
const BANDE_H = 56;             // hauteur sans message
const NOM_PX = 29;              // taille du pseudo (widget.css, .nom)
const NOM_MIN = 17;
const LISERE = 5;               // le papier rouge dépasse toujours un peu : la bande se lit sur n'importe quel fond
const TAU = Math.PI * 2;

const estDev = () => Boolean(document.querySelector('[data-marque=linedev]'));
function mesuresDe(cle) {
  const parMarque = ONDES[estDev() ? 'linedev' : 'latshow'];
  return ONDES.sons[parMarque[cle] || parMarque.follow] || null;
}

/** Où en est le morceau : lu sur le son lui-même s'il joue, sinon (son coupé, bloqué) compté depuis le début de l'alerte. */
function tempsDuSon(son, t) {
  return son && son.currentTime > 0 ? son.currentTime : t - SON_DELAI_MS / 1000;
}

/** Énergie des trois bandes à l'instant t du morceau, de 0 à 1. */
function energie(cle, t) {
  const mesures = mesuresDe(cle);
  const i = t * 30;
  const k = Math.floor(i);
  if (!mesures || t < 0) return [0, 0, 0];
  return mesures.b.map((b) => (k >= b.length - 1 ? 0 : (b[k] + (b[k + 1] - b[k]) * (i - k)) / 99));
}

const borne = (x) => Math.min(1, Math.max(0, x));
const doux = (x) => 1 - (1 - borne(x)) ** 3;

/** Dessine l'alerte à t secondes de son début (elle en dure `duree`), le morceau étant à `son` secondes. */
function dessiner(cle, t, duree, son) {
  const [grave, medium, aigu] = energie(cle, son);
  const ouverte = doux(t / 0.5) * (1 - doux((t - duree + 0.4) / 0.4));
  const mots = $('mots');
  mots.style.opacity = String(doux((t - 0.18) / 0.4) * (1 - borne((t - duree + 0.35) / 0.25)));
  // Une sinusoïde (trois crêtes) dont la hauteur suit la musique ; les aigus la font frissonner. Derrière, la même décalée.
  const boite = $('alerte').offsetHeight;
  const haut = boite - (BANDE_H + Math.max(0, mots.offsetHeight - BANDE_H) * ouverte);
  const ampleur = (grave * 21 + medium * 19) * ouverte;
  const bout = BANDE_L * ouverte;
  const bord = (force, phase, leve) => {
    const points = [`0 ${boite}`];
    for (let pas = 0; pas <= Math.ceil(bout / 2); pas++) {
      const x = Math.min(bout, pas * 2);
      const vagues = ampleur * (0.5 + 0.5 * Math.sin((TAU * x) / 128 - 3.4 * t + phase)) + aigu * 3.2 * ouverte * (0.5 + 0.5 * Math.sin((TAU * x) / 42 + 7 * t + phase));
      points.push(`${x.toFixed(1)} ${(haut - leve - force * Math.max(0, Math.sin((Math.PI * x) / BANDE_L)) ** 0.55 * vagues).toFixed(1)}`);
    }
    points.push(`${bout.toFixed(1)} ${boite}`);
    return `path('M${points.join('L')}Z')`;
  };
  $('arriere').style.clipPath = bord(1.25, 2.6, LISERE);
  $('avant').style.clipPath = bord(0.9, 0, 0);
}

function jouerSon(cle) {
  const url = (cle && reglages[`son_${cle}`]) || reglages.son;
  if (!url || sonCoupe) return null;
  try {
    const son = new Audio(url);
    son.volume = Math.min(1, Math.max(0, nombre('volume', 40) / 100));
    son.play().catch(() => {});
    return son;
  } catch (erreur) {
    console.error('[alertes] son', erreur);
    return null;
  }
}

// ---------- Bouton « Tester toutes les alertes » ----------

function demonstration() {
  const exemples = plateforme === 'youtube'
    ? [
        ['subscriber-latest', { name: 'Exemple' }],
        ['sponsor-latest', { name: 'Exemple', amount: 3 }],
        ['superchat-latest', { name: 'Exemple', amount: 5, message: 'Merci pour le live !' }],
        ['tip-latest', { name: 'Exemple', amount: 5, message: 'Continue comme ça.' }],
      ]
    : [
        ['follower-latest', { name: 'Exemple' }],
        ['subscriber-latest', { name: 'Exemple', amount: 3, tier: '1000', message: 'Trois mois déjà !' }],
        ['subscriber-latest', { name: 'Exemple', sender: 'Exemple', amount: 5, bulkGifted: true }],
        ['tip-latest', { name: 'Exemple', amount: 5, message: 'Merci pour le live !' }],
        ['cheer-latest', { name: 'Exemple', amount: 500, message: 'Cheer500 Bien joué' }],
        ['raid-latest', { name: 'Exemple', amount: 42 }],
      ];
  for (const [ecouteur, evt] of exemples) {
    const alerte = construire(ecouteur, evt);
    if (alerte) { alerte.cle = cleDe(ecouteur, alerte); file.push(alerte); }
  }
  suivant();
}

// ---------- Énergie des morceaux ----------
// Écrit par habiller.mjs d'après alertes/onde/enveloppes.js et alertes/sons/sons-alertes.json : ne pas modifier à la main.
/* <ondes> */
const ONDES = {"latshow":{"follow":"follow","abonne":"yt-abonne","sub":"abonnement","resub":"resub","gift":"gift","membre":"yt-membre","tip":"don","superchat":"superchat","cheer":"bits","raid":"raid"},"linedev":{"follow":"","abonne":"linedev-abonne","sub":"","resub":"","gift":"linedev-membre","membre":"linedev-membre","tip":"linedev-tip","superchat":"linedev-superchat","cheer":"","raid":""},"sons":{"abonnement":{"d":5.1,"b":[[1,2,9,9,8,6,5,4,76,90,82,73,64,52,40,31,23,18,14,11,9,7,6,5,4,4,3,9,10,9,7,6,5,4,4,3,3,13,15,13,11,9,7,9,99,99,90,98,99,86,71,55,41,30,23,17,60,99,99,85,69,53,39,29,21,16,14,13,10,8,6,5,4,4,3,4,22,25,24,21,17,14,11,8,7,61,99,99,85,69,55,46,37,30,23,19,15,12,10,8,9,11,11,11,10,10,10,7,6,5,4,4,3,3,3,3,3,3,2,3,4,5,5,5,58,70,64,53,41,31,23,17,12,9,7,5,4,3,2,2,1,1,1,1,1,1,1,1,1,0,0,0,0],[2,9,20,23,21,16,13,10,26,29,27,26,31,46,63,73,78,78,76,76,74,74,73,73,80,90,87,93,99,99,95,89,84,79,78,81,86,93,98,99,98,95,90,87,86,81,66,58,52,43,36,31,30,35,39,38,53,53,45,37,31,31,39,45,61,71,99,99,98,88,81,74,68,65,70,75,74,73,72,70,67,63,61,73,80,79,75,63,52,45,43,53,67,75,80,79,78,77,76,75,75,75,76,73,69,99,99,97,92,87,82,79,78,79,79,80,80,79,76,71,67,64,64,75,73,63,49,38,31,26,24,26,27,26,24,23,22,20,19,18,17,17,16,15,18,18,14,12,9,8,6,5,3],[8,13,15,15,14,14,14,14,45,60,57,49,44,50,73,84,83,83,94,97,92,85,79,75,73,72,68,92,99,99,87,74,63,59,60,63,68,90,97,92,84,76,68,65,61,52,48,66,67,59,48,38,32,28,25,24,57,73,69,58,45,36,31,30,30,29,99,99,96,79,62,50,42,40,38,44,77,79,70,57,46,38,33,29,27,61,77,73,63,52,48,57,78,86,85,97,99,95,91,86,80,76,73,68,65,99,99,92,78,67,61,59,60,62,72,83,81,74,65,57,52,49,47,45,45,45,41,33,26,21,17,15,13,12,26,28,24,20,16,13,11,9,8,10,15,15,12,10,8,6,5,4,3]]},"bits":{"d":3.8,"b":[[1,2,6,7,6,4,3,3,74,91,84,68,53,42,82,99,90,71,55,42,33,27,23,21,19,17,15,14,12,11,11,10,15,45,95,95,81,63,49,38,31,26,22,20,17,16,76,99,99,99,99,99,98,88,70,55,44,36,30,25,22,20,18,17,16,15,14,14,14,13,48,91,90,75,59,47,37,29,24,20,17,15,13,12,12,11,10,10,9,8,8,7,6,6,5,5,5,5,4,4,4,3,3,3,2,2,2,2,2,4,4,4,3],[3,12,26,30,27,21,16,13,71,98,98,95,93,92,97,99,99,97,95,95,93,90,98,99,97,93,93,94,91,92,93,91,88,88,96,93,86,83,80,76,74,69,66,66,66,63,82,86,91,99,98,96,93,84,75,68,65,64,70,72,70,68,76,83,90,90,85,81,79,79,94,99,96,90,84,81,78,74,71,66,61,59,57,56,55,53,52,52,50,46,42,39,38,38,36,34,31,29,27,26,24,21,19,17,15,13,11,9,8,7,6,5,4],[8,12,14,14,14,13,13,13,84,93,83,69,58,50,44,72,77,71,67,65,67,64,60,55,51,48,99,99,99,88,73,62,52,96,97,78,63,51,42,35,31,28,25,22,21,20,23,23,22,21,20,93,97,82,68,57,47,76,92,85,68,56,47,57,98,96,82,68,59,54,93,99,90,79,71,63,99,99,93,90,84,71,66,66,62,52,43,36,33,49,49,41,33,27,23,31,32,28,22,18,15,16,18,17,13,10,8,7,7,7,5,4,3]]},"don":{"d":5.3,"b":[[1,2,6,7,6,4,3,2,28,54,65,64,64,63,59,55,52,52,60,65,64,63,63,62,60,61,61,62,64,61,55,53,54,60,64,64,63,61,57,53,48,44,42,45,52,58,64,67,70,70,69,67,64,61,56,52,49,46,43,43,46,75,84,80,76,73,71,69,68,67,66,72,72,70,66,61,57,53,51,48,47,46,46,45,45,45,45,52,56,59,99,99,96,93,99,99,99,99,99,96,89,80,68,58,55,60,74,85,90,94,94,94,91,85,77,72,69,66,63,62,59,57,58,61,60,58,55,52,48,46,43,41,39,36,33,31,29,28,27,26,25,24,23,21,19,17,16,14,13,12,11,9,8,7,6,5,4,3],[3,10,22,25,23,18,14,11,44,82,82,81,99,99,99,99,98,99,99,99,98,99,99,98,97,97,95,94,93,95,95,94,93,92,91,91,91,91,92,91,90,90,90,89,89,88,90,89,89,88,87,87,86,85,84,84,83,82,81,80,83,92,91,88,85,83,82,81,80,78,77,78,76,69,61,55,50,47,43,42,41,39,38,36,34,33,33,32,31,61,86,93,92,89,87,85,82,82,81,79,80,86,90,90,88,87,86,85,84,81,78,74,70,67,65,64,62,61,60,60,59,77,79,73,68,64,61,57,54,51,48,46,44,42,40,38,36,36,35,34,33,30,28,25,23,20,18,16,14,12,10,9,8,6,5,4,3,3],[13,22,25,25,24,23,23,23,79,99,99,91,80,71,64,59,56,54,51,48,47,48,47,46,45,44,43,43,48,58,60,56,51,50,47,43,39,36,33,31,31,31,30,29,32,35,35,35,34,94,99,99,91,78,67,58,52,47,43,40,38,37,37,36,34,32,30,29,28,33,44,44,40,36,34,34,33,35,42,44,44,50,49,46,42,38,37,38,45,72,99,99,99,91,80,70,63,58,54,51,47,45,45,50,48,45,42,43,51,50,48,51,50,48,47,44,42,42,44,43,41,38,36,39,38,35,31,29,27,25,23,57,68,63,55,45,37,32,28,24,20,18,18,17,15,13,11,11,10,9,7,7,6,5,4,4,3,2]]},"follow":{"d":3.8,"b":[[1,2,6,7,6,5,3,3,77,99,95,80,73,71,70,70,76,78,75,66,59,54,51,49,50,56,56,64,99,99,84,70,61,55,50,46,40,96,99,83,67,56,48,43,40,37,36,35,42,47,46,46,49,62,66,62,87,97,88,71,56,43,34,32,36,36,99,99,88,74,64,56,52,49,46,43,42,39,36,34,74,76,64,52,42,60,61,50,42,39,37,36,35,33,31,28,23,20,20,21,21,20,19,17,16,15,13,10,8,7,5,4,3],[3,11,24,27,25,19,15,12,77,81,68,54,44,37,32,27,22,19,17,34,78,94,93,91,88,84,82,93,93,90,89,89,95,95,91,83,70,91,91,72,58,50,44,40,37,36,35,33,99,99,99,99,94,91,89,87,99,99,82,73,72,70,64,63,70,73,91,93,92,89,84,80,78,82,92,94,93,92,95,91,88,83,66,53,46,58,58,47,41,38,36,33,30,29,29,28,27,25,23,20,18,16,14,12,12,13,12,11,10,8,7,6,5],[6,9,10,10,10,10,10,10,20,23,21,18,16,15,14,13,12,12,16,18,33,36,35,35,33,32,44,80,99,99,96,82,64,51,41,33,27,26,26,22,18,16,14,12,11,10,10,13,19,21,26,31,32,32,39,48,49,45,37,32,30,29,26,23,21,51,99,99,99,89,73,61,51,43,39,37,36,34,31,28,26,24,20,17,16,16,15,13,12,11,10,10,9,9,9,8,8,7,6,5,4,3,3,2,12,16,15,13,10,8,6,4,3]]},"gift":{"d":6.32,"b":[[1,2,8,8,7,5,4,3,6,99,99,87,71,62,88,88,74,62,55,51,47,45,43,91,99,99,82,68,60,55,53,51,48,45,41,36,31,65,79,72,56,44,36,32,30,31,45,50,48,45,42,41,39,38,36,35,34,33,32,30,28,26,23,20,17,14,12,11,10,9,9,8,8,8,8,16,54,99,99,96,91,84,78,73,69,65,89,98,91,80,70,83,90,80,65,55,50,47,70,83,79,99,99,85,72,60,51,43,38,35,39,51,55,54,52,71,69,55,46,41,38,38,41,42,44,43,41,39,37,65,69,62,54,48,54,59,53,44,37,30,72,77,67,57,50,44,37,29,57,70,65,56,44,40,62,69,65,59,53,45,39,33,28,24,49,51,43,34,29,33,33,29,24,20,19,22,21,20,19,19,16,13,11,9,7,6,5,4,3],[3,10,21,25,22,18,14,11,33,74,73,63,57,55,55,54,53,51,47,53,70,77,82,82,78,76,77,79,79,79,78,77,77,76,76,75,74,99,99,93,86,80,76,72,70,74,78,82,79,73,72,74,74,73,72,73,72,69,67,73,80,84,85,86,86,84,99,99,93,88,86,83,79,77,75,75,99,99,94,91,88,85,83,78,76,74,83,81,69,61,58,64,66,64,64,75,85,86,84,82,78,83,82,77,74,74,72,66,63,62,66,75,75,75,85,97,94,85,79,72,60,46,34,26,77,90,85,79,74,72,69,66,64,64,64,63,61,59,60,68,75,74,73,93,99,94,84,77,73,68,61,52,43,99,99,97,90,82,77,70,63,57,52,46,43,40,36,31,28,25,23,22,22,20,18,17,16,15,15,14,13,11,10,9,7,6,5,4,3],[5,8,9,8,8,8,8,8,43,47,43,42,40,37,34,30,26,23,21,19,17,15,14,13,12,11,11,11,11,11,10,10,10,13,13,12,52,78,76,66,54,40,30,23,19,15,13,72,99,99,99,95,90,85,80,71,66,62,52,44,38,34,29,24,21,18,79,83,70,57,48,62,62,52,44,51,93,91,76,62,51,44,39,34,30,65,97,94,87,84,80,76,72,65,56,48,42,36,32,28,24,20,18,16,14,57,58,46,36,30,26,23,21,19,64,69,60,49,38,30,23,18,14,11,56,92,99,99,99,94,91,89,80,76,72,60,50,44,39,33,28,24,20,69,99,99,83,65,65,79,72,56,45,45,56,55,53,47,41,36,31,27,23,54,55,46,42,41,39,36,31,27,24,20,16,13,10,8,7,6,4,3,5,5,4,3,2,2,1]]},"linedev-abonne":{"d":3.85,"b":[[1,2,6,7,6,5,3,3,73,99,95,82,72,65,61,57,55,53,52,51,50,46,38,28,20,15,11,25,87,99,91,74,55,40,30,22,16,31,98,99,86,77,71,63,53,43,36,48,75,85,85,84,83,82,81,80,79,78,99,98,85,77,71,72,99,98,87,86,91,83,67,50,36,27,20,15,33,60,67,65,63,59,52,42,32,23,17,47,62,58,49,44,40,37,34,31,29,27,25,23,22,20,18,17,15,14,12,11,11,9,7,5,4,3,2],[3,13,27,31,29,22,17,14,62,64,53,44,39,35,32,30,28,28,35,37,37,35,33,30,27,24,22,99,99,98,84,68,53,41,32,26,24,50,99,99,79,67,58,50,43,37,33,35,44,44,44,44,43,43,42,41,40,98,99,82,65,53,45,91,93,76,94,99,93,80,65,51,40,33,28,23,23,39,51,51,50,49,47,45,43,41,39,71,70,54,43,35,30,26,22,20,18,16,15,13,12,11,9,8,7,6,11,13,12,10,8,6,4,3,2],[5,7,8,8,8,8,8,8,16,20,19,16,14,12,11,11,21,56,99,99,99,97,86,73,64,57,51,63,91,96,91,79,63,49,38,30,72,99,99,90,78,68,64,63,61,57,53,49,43,39,34,31,28,25,23,21,19,20,24,24,26,28,29,32,31,29,66,89,90,87,77,62,50,41,33,29,27,26,29,29,27,24,21,19,16,14,20,30,29,23,18,14,11,9,7,5,5,13,16,15,13,12,10,8,7,6,7,10,10,9,8,6,4,3,2]]},"linedev-membre":{"d":5.23,"b":[[1,2,9,10,9,7,5,4,72,99,98,88,77,69,63,59,55,52,50,49,47,45,43,42,68,99,99,89,75,64,56,50,45,42,39,37,36,35,34,33,32,31,31,30,29,28,28,28,27,27,27,27,26,26,26,25,25,25,87,99,93,81,64,52,44,37,33,29,30,31,28,26,24,23,82,99,94,81,63,51,42,35,29,24,20,17,15,13,12,92,99,91,77,66,59,53,49,46,43,42,41,40,39,38,38,94,99,94,82,69,59,52,46,42,39,36,34,32,30,28,27,26,24,23,23,24,23,22,20,19,18,17,16,15,14,13,12,11,21,31,30,26,21,17,13,11,9,7,6,5,4,4,3,2,2,1],[2,8,17,20,18,14,11,9,52,95,99,99,99,99,99,99,99,98,98,97,95,95,94,93,93,90,88,85,95,95,92,88,85,84,81,79,79,77,76,74,74,73,71,71,81,84,79,75,72,69,68,65,64,63,62,61,60,59,61,60,57,55,55,53,52,52,51,50,75,79,71,64,60,56,61,61,57,54,50,49,47,46,43,35,27,20,15,11,8,37,69,83,87,85,84,83,81,81,79,79,78,76,76,74,74,80,81,77,77,86,82,78,74,71,69,65,64,61,58,56,53,51,49,47,51,54,51,46,43,39,36,33,31,29,26,25,23,21,21,20,18,16,15,13,12,11,10,8,8,8,7,6,5,4,3,2],[7,12,13,13,13,12,12,12,22,28,27,26,26,28,28,27,26,24,82,83,67,53,43,35,31,29,26,22,96,99,96,80,61,47,37,29,24,19,54,85,81,62,47,35,99,99,95,78,59,48,39,31,24,19,15,13,11,9,77,80,66,51,38,29,22,19,16,13,99,99,97,81,60,44,38,33,27,20,40,85,84,64,48,36,28,22,18,15,13,26,26,23,18,14,11,10,9,7,62,86,81,62,47,35,27,25,25,20,87,99,99,91,68,50,37,28,22,17,13,71,72,57,43,32,60,79,76,66,49,38,30,24,18,14,10,8,7,5,12,24,24,18,14,10,8,6,5,4,9,11,11,9,7,5,4,3]]},"linedev-superchat":{"d":6.41,"b":[[1,2,7,7,6,5,4,3,87,97,87,72,58,49,44,46,62,72,75,99,99,88,74,59,87,93,82,69,58,52,47,44,47,55,54,54,53,58,79,89,89,88,87,86,85,85,84,83,82,81,80,79,79,79,78,77,76,99,99,87,72,58,48,42,39,38,37,42,62,77,84,85,86,85,85,84,83,82,81,81,80,79,78,79,79,78,92,99,94,79,64,50,40,33,28,25,25,86,99,96,81,65,77,92,85,73,60,53,48,42,39,37,34,31,28,26,48,60,59,57,54,51,47,42,38,33,31,60,84,86,85,84,82,80,79,99,99,92,77,62,50,41,34,31,28,27,48,50,47,45,43,40,39,37,34,32,30,27,25,23,22,20,19,18,17,53,54,45,37,28,23,21,20,23,23,23,30,30,24,19,16,16,15,13,10,8,7,5,4,3,3,2],[3,11,23,26,24,19,15,12,65,69,58,46,38,34,33,45,57,63,64,92,90,73,57,45,89,91,74,58,84,99,92,81,73,88,99,99,91,81,79,80,80,80,79,78,76,74,72,71,70,69,68,67,73,77,76,75,74,99,98,79,61,48,48,57,55,51,43,96,99,99,95,91,87,84,81,78,75,73,71,69,68,67,68,74,76,75,89,87,74,58,46,39,35,38,47,47,46,80,83,72,56,44,85,89,75,58,74,99,95,86,79,75,72,69,65,59,57,67,74,77,76,76,75,74,72,68,63,61,61,61,70,74,71,67,64,96,95,79,62,49,41,38,41,55,58,93,99,99,96,92,86,80,75,69,64,59,54,49,44,40,37,33,30,28,26,46,45,35,27,22,19,17,19,21,20,20,25,24,18,14,13,15,14,11,9,9,8,7,6,5,4,3],[5,8,9,9,9,9,9,9,27,39,37,31,26,22,18,16,14,12,30,37,36,35,30,24,24,35,34,29,82,99,99,92,78,71,68,59,48,40,38,36,29,23,18,15,12,9,8,27,35,33,26,20,16,13,11,9,7,31,41,39,32,26,25,24,21,18,15,98,99,99,94,81,65,51,40,32,27,33,34,28,22,17,14,11,10,8,21,38,38,32,26,21,16,13,10,8,27,34,36,36,31,25,23,34,34,30,75,99,99,94,82,66,51,40,32,25,33,34,29,23,18,15,12,10,9,19,36,35,29,22,17,14,12,10,8,25,40,39,33,27,21,17,13,10,8,89,99,99,97,86,71,55,43,34,26,28,30,26,20,15,12,10,8,6,5,19,21,19,15,12,9,7,5,4,6,9,10,10,9,7,6,5,5,5,6,8,8,7,6,5,4,3]]},"linedev-tip":{"d":5.62,"b":[[1,2,6,7,6,4,3,2,76,99,95,80,66,56,49,44,40,37,34,33,32,31,31,30,32,99,99,89,74,64,60,60,58,52,48,45,43,42,41,41,40,91,99,94,80,67,60,55,52,48,45,43,41,37,30,25,22,19,19,29,35,35,35,79,98,93,77,63,54,49,46,42,38,33,46,53,48,40,35,31,29,35,36,34,33,31,38,40,39,37,36,33,32,30,29,26,93,99,93,78,64,55,49,45,41,38,35,32,29,27,25,24,55,99,99,87,71,60,57,56,52,46,41,37,33,30,28,26,24,81,95,86,70,57,48,41,36,32,28,25,22,20,17,15,14,18,30,29,25,21,18,28,31,28,22,17,14,11,9,8,6,5,5,4,4,3,2,1],[2,7,16,19,17,13,10,8,39,41,35,31,31,34,35,37,37,36,35,35,35,35,34,33,38,50,48,41,40,46,60,64,61,58,55,52,50,49,47,46,44,54,53,45,40,41,47,49,50,49,48,47,62,98,99,95,99,99,99,99,99,98,96,95,89,74,68,81,99,98,92,88,87,84,84,90,87,84,84,89,88,87,90,94,93,93,93,92,90,90,89,85,82,89,89,86,85,78,62,52,47,44,42,40,40,39,38,37,36,35,35,34,51,51,45,39,37,38,56,59,55,51,48,44,41,39,37,36,34,45,45,37,33,31,30,29,28,27,26,25,24,22,21,20,19,18,18,17,16,16,16,18,18,14,12,10,10,9,8,7,6,5,5,5,4,3,3,2],[9,15,17,17,16,16,16,16,23,47,58,57,58,64,67,71,72,71,71,71,73,73,70,64,59,55,50,47,45,43,61,98,99,93,80,68,59,55,50,45,40,36,35,33,30,27,26,26,32,35,34,31,41,78,92,88,86,92,92,99,99,99,98,92,81,68,61,60,59,57,56,54,52,51,68,99,99,92,79,69,62,58,53,50,48,47,54,53,49,45,42,62,74,71,65,61,59,52,44,38,32,28,28,34,33,29,25,27,37,36,32,27,25,25,24,25,24,22,68,99,99,90,74,59,49,44,38,32,27,25,26,26,25,22,20,38,47,45,38,32,26,23,21,20,17,14,14,16,15,13,11,10,10,9,7,6,5,5,5,4,4,3,5,7,6,5,4,3]]},"raid":{"d":6.49,"b":[[0,1,5,6,5,4,3,2,89,99,95,90,82,70,58,46,35,27,20,14,11,68,99,99,93,86,78,74,70,67,64,59,55,54,53,51,51,48,40,35,54,68,66,63,61,57,50,42,32,24,19,98,99,95,87,77,70,66,64,60,59,87,93,87,79,69,56,48,63,70,66,58,48,41,34,27,20,15,11,8,6,5,4,3,2,2,2,60,99,99,93,81,67,54,41,31,23,17,12,9,7,64,86,82,73,65,55,43,33,25,23,47,58,56,53,49,45,38,44,54,50,49,62,64,61,52,40,30,22,19,74,85,81,78,76,72,69,68,66,65,66,99,99,93,85,74,61,49,48,58,54,47,40,34,28,21,16,11,8,6,5,3,3,2,2,1,13,50,57,54,49,41,33,26,20,15,11,8,6,6,22,26,24,21,18,15,13,11,9,8,6,5,4,3],[3,10,22,25,23,18,14,11,72,92,89,83,77,66,51,39,29,22,17,13,11,73,90,86,80,75,71,68,66,64,82,99,99,88,73,61,49,39,38,60,65,62,54,46,39,33,27,21,15,11,10,92,96,83,73,65,59,55,52,49,63,99,96,81,69,59,49,44,44,44,92,99,95,81,66,52,39,29,21,16,12,10,8,6,5,4,3,77,96,91,82,79,84,83,79,72,63,53,44,37,31,77,93,90,84,77,69,56,46,39,97,99,99,93,86,81,76,66,56,48,41,41,61,65,64,62,60,55,45,40,75,86,86,87,86,85,83,81,79,77,79,99,99,89,78,65,54,48,47,80,99,98,85,70,55,42,31,23,17,12,9,8,6,4,3,3,31,54,59,56,50,42,33,24,18,13,9,7,5,12,21,21,19,17,15,14,12,10,9,8,8,7,5,4],[8,14,16,16,15,15,15,15,15,20,21,20,19,18,17,17,16,15,15,15,14,15,16,17,17,17,16,15,15,14,62,99,99,87,69,52,40,30,25,22,20,17,15,12,10,7,6,4,3,2,2,11,13,11,10,9,8,8,7,7,9,13,12,11,9,8,7,6,6,6,99,99,99,82,63,47,35,26,19,14,11,10,9,7,5,4,3,9,14,15,18,21,21,20,18,16,14,11,10,8,7,18,21,19,17,16,13,11,9,8,99,99,98,81,64,51,43,35,27,22,17,16,16,16,15,14,13,11,9,8,11,16,17,17,17,16,15,14,13,12,11,12,12,11,9,8,7,6,6,76,99,99,86,66,50,37,27,20,14,11,9,8,6,5,4,3,4,9,14,14,13,11,8,6,4,3,2,2,1,2,3,3,3,3,3,2,2,2,1,6,7,6,5,3]]},"resub":{"d":5.23,"b":[[1,3,13,14,12,9,7,5,76,99,95,81,68,56,46,38,32,28,32,36,35,37,43,46,45,45,47,50,50,48,41,31,24,19,41,42,34,26,78,99,99,95,89,83,79,76,74,73,73,71,69,66,63,60,57,55,54,57,84,99,99,89,83,77,72,66,63,60,64,67,66,66,61,53,47,42,41,53,91,99,99,90,84,81,78,74,70,67,63,58,53,48,44,42,42,49,54,56,65,68,67,67,66,65,69,69,69,71,70,67,65,61,57,56,55,54,53,49,48,48,47,46,46,44,40,36,33,30,28,26,25,24,24,24,30,32,30,26,23,20,17,15,13,11,10,9,8,7,6,6,6,5,5,4,3,2],[2,8,18,21,19,15,11,9,30,40,42,45,44,42,40,39,37,36,99,99,99,99,99,99,97,93,90,90,94,92,87,82,79,74,71,76,76,73,87,90,86,83,79,74,71,68,70,76,75,73,71,69,67,64,59,55,52,50,58,64,62,65,69,69,68,65,63,61,58,56,54,50,46,44,42,41,42,45,56,55,50,47,45,42,41,41,41,41,60,84,89,85,80,83,99,98,94,93,93,93,91,86,81,74,65,54,44,35,29,24,19,16,13,11,10,9,8,8,15,29,42,44,41,37,35,32,30,30,29,29,30,30,28,27,26,28,27,26,26,27,25,23,20,18,16,14,12,11,10,9,8,7,6,5,4,3],[6,9,11,10,10,10,10,10,49,55,49,40,32,28,27,28,26,26,62,92,99,96,88,77,69,61,52,43,78,99,99,99,99,99,99,99,99,97,94,88,73,59,48,40,37,35,32,28,82,97,89,71,56,45,43,42,38,35,69,71,61,50,42,37,35,34,31,29,82,98,90,73,60,50,47,46,42,40,71,72,60,48,38,30,28,28,25,20,80,97,89,71,54,41,39,39,34,31,34,33,28,23,18,15,12,10,8,7,6,5,4,4,3,3,4,5,5,6,6,7,7,8,8,9,9,10,11,11,11,11,11,11,10,10,11,11,12,13,21,30,32,30,26,22,18,15,13,11,10,10,9,7,6,4,3,3]]},"superchat":{"d":6.53,"b":[[1,2,10,11,9,7,5,4,70,98,95,84,73,64,54,43,35,29,24,21,19,18,17,17,17,99,99,91,79,67,57,47,38,31,26,23,21,20,78,99,96,84,73,64,54,43,35,29,25,23,21,19,18,18,17,17,17,17,78,99,96,85,74,64,55,44,35,29,25,22,20,19,18,18,20,99,99,91,79,69,60,49,39,32,28,24,22,20,75,99,96,85,74,65,55,43,34,27,22,19,17,15,14,13,13,12,12,11,11,11,10,9,10,11,11,10,9,9,78,99,96,84,73,64,54,42,33,26,21,18,16,15,13,12,12,11,11,11,10,10,10,9,11,17,18,18,21,21,20,19,17,17,17,16,15,13,12,14,16,15,15,15,14,13,12,11,10,10,42,56,53,46,39,33,28,22,17,14,11,9,8,6,6,5,4,4,3,3,7,9,8,7,5,4,3],[2,8,17,20,18,14,11,9,54,59,53,49,46,47,58,66,67,69,73,75,79,82,85,87,88,93,89,74,73,99,99,91,85,81,81,85,85,84,93,89,74,62,55,51,50,61,70,76,87,88,87,88,89,90,89,88,89,92,97,92,76,63,55,51,55,64,65,72,91,99,99,97,95,94,93,94,89,75,65,60,56,56,65,73,81,84,84,84,93,90,77,68,63,59,56,56,60,64,65,79,88,89,91,92,90,87,85,84,96,99,99,97,96,94,96,95,93,92,99,95,80,70,64,59,58,58,61,68,81,88,88,88,90,89,86,84,83,82,81,80,78,76,75,73,72,70,70,70,90,99,99,94,91,89,88,86,85,84,82,78,76,72,69,67,72,76,73,67,63,57,47,38,32,28,25,24,23,22,21,21,20,19,19,17,16,15,13,12,11,10,8,6,5,4,3],[7,11,13,13,12,12,12,12,77,99,92,77,66,59,54,49,44,40,63,75,70,60,54,50,50,48,43,39,68,99,99,90,76,68,82,81,70,59,58,66,62,52,44,39,36,36,34,32,69,82,75,62,55,50,45,43,42,44,59,68,64,52,44,40,87,96,86,74,74,99,99,89,79,73,69,62,54,49,70,81,74,60,52,51,83,86,79,74,72,73,69,61,55,51,49,47,44,42,64,77,72,64,58,56,57,56,53,52,75,99,99,88,74,63,76,77,65,56,57,69,64,55,47,41,76,78,67,58,69,81,75,63,55,50,46,42,39,36,61,74,69,57,50,48,62,61,55,53,82,99,99,91,81,76,72,67,60,54,52,50,47,43,39,37,54,64,61,56,52,49,45,38,32,28,25,22,20,19,18,17,16,15,14,14,16,16,13,12,10,9,8,7,5,4,3]]},"yt-abonne":{"d":3.8,"b":[[1,2,7,7,6,5,4,3,99,99,86,66,53,45,41,39,37,34,41,53,54,53,53,52,52,51,50,49,94,99,90,74,61,52,45,40,36,99,99,87,69,58,53,53,55,54,53,51,50,48,46,44,43,42,41,39,38,55,71,71,70,69,67,65,63,58,62,92,92,82,68,57,48,41,36,32,29,26,24,22,20,19,41,42,34,43,71,69,54,41,33,28,24,21,19,18,17,19,18,17,16,15,14,12,11,11,11,10,8,7,5,4,3],[2,9,19,22,20,16,12,10,31,34,30,28,32,43,52,54,53,51,68,82,82,84,89,90,90,88,86,91,99,98,96,94,92,90,88,86,83,79,71,56,45,40,39,45,47,46,44,41,38,35,32,30,29,33,37,39,53,75,99,99,99,99,99,91,76,62,79,89,84,79,74,69,64,58,53,47,43,41,39,37,36,34,31,27,22,26,29,25,21,18,18,24,26,25,24,24,28,27,27,26,25,24,23,21,18,17,15,14,12,10,8,7,5],[12,20,23,23,22,22,21,21,22,26,25,24,24,29,35,37,36,35,40,41,39,37,35,35,35,34,33,99,99,99,96,87,76,70,66,62,57,51,44,33,26,21,18,17,18,20,20,22,21,21,21,23,23,24,25,25,43,49,71,85,84,82,77,68,55,46,99,99,98,91,76,62,52,45,39,35,32,29,27,25,24,22,20,18,15,18,18,14,12,10,11,14,15,15,14,14,14,13,12,11,10,9,9,8,7,14,15,13,11,9,7,6,4]]},"yt-membre":{"d":5.68,"b":[[1,2,7,8,7,5,4,3,85,99,91,80,73,69,66,63,62,62,61,60,60,60,60,60,62,63,62,61,61,60,60,58,57,56,55,55,57,57,57,56,56,56,56,56,56,55,55,55,99,99,84,72,65,59,56,54,52,51,51,50,51,51,51,51,50,99,99,84,73,65,59,56,55,55,54,53,51,50,49,48,48,50,50,50,49,48,48,47,47,46,44,39,37,38,54,59,54,44,99,99,91,82,77,75,72,71,70,70,70,69,68,68,68,68,67,67,67,67,66,66,66,65,64,63,65,67,72,99,99,86,77,70,64,60,56,53,51,50,73,73,60,48,39,32,30,31,31,31,30,29,28,26,25,23,22,20,19,17,16,14,13,14,13,11,9,7,5,4,3,2],[2,7,16,18,17,13,10,8,37,44,43,51,75,96,95,95,99,96,92,97,95,89,82,75,71,67,65,63,59,54,60,87,86,78,68,60,55,51,47,45,43,41,38,37,35,34,34,34,47,46,40,36,33,31,30,29,28,27,27,27,26,26,25,25,26,50,50,42,38,34,32,32,33,32,30,60,99,99,88,80,79,78,73,65,56,48,41,37,42,59,59,59,75,86,85,84,83,82,79,74,66,63,61,60,61,64,67,80,96,99,99,99,99,99,98,95,90,87,82,73,68,84,89,83,78,75,74,72,65,59,56,53,50,46,42,53,55,51,48,44,39,36,34,33,32,32,29,28,27,27,27,26,26,26,26,26,26,24,21,19,17,15,12,10,9,7,6,5,4,3],[5,9,10,10,9,9,9,9,19,26,35,40,41,46,47,45,40,37,35,34,33,31,28,25,22,20,19,18,17,15,63,99,99,98,85,73,61,51,43,37,32,27,24,24,24,21,19,17,16,15,15,13,12,44,66,69,65,58,50,42,35,29,25,22,19,17,15,14,13,12,11,14,15,14,13,61,99,99,99,90,80,69,59,50,42,35,29,24,24,26,24,34,47,47,45,42,40,37,36,34,35,41,43,43,43,41,38,36,36,38,37,35,33,31,29,27,24,23,21,20,42,99,99,99,86,74,62,52,44,37,31,27,24,22,22,21,21,19,17,15,14,12,11,25,38,40,38,35,31,27,24,22,19,16,14,12,10,8,7,5,4,4,3,2,2,2,4,4,3,3]]}}};
/* </ondes> */
