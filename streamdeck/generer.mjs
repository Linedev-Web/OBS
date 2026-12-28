// Pages Stream Deck des lives : une touche « Live » sur la page d'accueil, qui ouvre Gaming, Montage, Dev et Plateau,
// et « Ouvrir les applis » (OBS, TikTok LIVE Studio, TikFinity, Social Stream Ninja : streamdeck/lancer-applis.ps1).
//
//   node streamdeck/generer.mjs            rend les icônes (streamdeck/icones/) et affiche les pages, n'écrit rien dans le Stream Deck
//   node streamdeck/generer.mjs --ecrire   ferme le logiciel Stream Deck, sauvegarde le profil, écrit nos pages, relance le logiciel
//   … --accueil                            ne touche qu'aux touches de la page d'accueil (Live, Envoi iPhone, Mon livre, Cockpit)
//
// Lit obs/seances.json (mêmes scènes, mêmes noms que les collections OBS). Les touches OBS passent par le module officiel
// d'Elgato (com.elgato.obsstudio), déjà relié à OBS par obs-websocket : la scène affichée s'allume, le micro coupé aussi.
// Seuls nos dossiers (identifiants fixes ci-dessous) sont réécrits ; les pages du client (météo, TikTok, Voicemod…) restent.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.resolve(ICI, '..');
const ECRIRE = process.argv.includes('--ecrire');
const ACCUEIL_SEUL = process.argv.includes('--accueil');
const SD = path.join(process.env.APPDATA, 'Elgato', 'StreamDeck');
const LOGICIEL = 'C:\\Program Files\\Elgato\\StreamDeck\\StreamDeck.exe';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CONHOST = path.join(process.env.WINDIR, 'System32', 'conhost.exe');
const ICONES = path.join(ICI, 'icones');
const conf = JSON.parse(fs.readFileSync(path.join(RACINE, 'obs', 'seances.json'), 'utf8'));

// Identifiants stables : régénérer remplace nos pages au lieu d'en ajouter.
const uuidDe = (nom) => { const h = crypto.createHash('md5').update('live-streamdeck:' + nom).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`.toUpperCase(); };
const imageDe = (nom) => crypto.createHash('md5').update('img:' + nom).digest('hex').toUpperCase().slice(0, 26) + 'Z.png';

// ---------- Icônes ----------
const aRendre = new Map();
function icone(id, params) { aRendre.set(id, params); return id; }
function rendreIcones() {
  fs.mkdirSync(ICONES, { recursive: true });
  if (ACCUEIL_SEUL) { const utiles = new Set([entree, ...Object.values(outilsAccueil)].flatMap((a) => a._images)); for (const id of aRendre.keys()) if (!utiles.has(id)) aRendre.delete(id); }
  // Toutes les touches sur une seule planche, découpée ensuite (2026-12-28) : un Chrome par touche prenait plus de deux
  // minutes, Stream Deck fermé pendant ce temps avec --ecrire.
  const COLONNES = 12;
  const ids = [...aRendre.keys()];
  const travail = fs.mkdtempSync(path.join(os.tmpdir(), 'streamdeck-'));
  const planche = path.join(travail, 'planche.html');
  const modele = pathToFileURL(path.join(ICI, 'icone.html')).href;
  fs.writeFileSync(planche, `<!doctype html><meta charset="utf-8"><style>*{margin:0;padding:0}body{width:${COLONNES * 144}px;display:grid;grid-template-columns:repeat(${COLONNES},144px)}iframe{width:144px;height:144px;border:0;display:block}</style>${
    ids.map((id) => `<iframe src="${modele}?${new URLSearchParams(aRendre.get(id)).toString().replaceAll('&', '&amp;')}"></iframe>`).join('')}`);
  const image = path.join(travail, 'planche.png');
  const lignes = Math.ceil(ids.length / COLONNES);
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--force-device-scale-factor=1', `--user-data-dir=${path.join(travail, 'chrome')}`,
    '--virtual-time-budget=8000', `--window-size=${COLONNES * 144},${lignes * 144}`, `--screenshot=${image}`, pathToFileURL(planche).href], { stdio: 'ignore', timeout: 60000 });
  const png = fs.readFileSync(image);
  if (png.readUInt32BE(16) !== COLONNES * 144 || png.readUInt32BE(20) < lignes * 144) throw new Error('Planche des touches à la mauvaise taille : rien n’est écrit');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', image, ...ids.flatMap((id, i) => ['-vf', `crop=144:144:${(i % COLONNES) * 144}:${Math.floor(i / COLONNES) * 144}`, '-frames:v', '1', '-update', '1', path.join(ICONES, id + '.png')])]);
  fs.rmSync(travail, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  console.log(aRendre.size, 'icônes rendues dans', ICONES);
}

// ---------- Actions ----------
const OBS = { Name: 'OBS Studio', UUID: 'com.elgato.obsstudio', Version: '3.0.3.31' };
const modeles = {}; // modules intégrés au Stream Deck, repris des pages existantes (nom et version exacts)
function action(uuid, nom, plugin, settings, images, etat = 0) {
  // Les actions intégrées au Stream Deck (dossier, retour, site) n'ont pas de champ Plugin : on reprend le modèle tel quel.
  if (!plugin && !modeles[uuid]) throw new Error(`Pas de modèle pour l'action ${uuid}`);
  const p = plugin ?? modeles[uuid].Plugin;
  return { ActionID: crypto.randomUUID(), LinkedTitle: true, Name: nom ?? modeles[uuid]?.Name ?? uuid, Plugin: p, Resources: null, Settings: settings, State: etat,
    States: images.map((img) => ({ Image: 'Images/' + imageDe(img), ShowTitle: false, Title: '' })), UUID: uuid, _images: images };
}
const retour = (m) => action('com.elgato.streamdeck.profile.backtoparent', null, null, {}, [icone(`retour-${m}`, { m, t: 'Retour', f: 'rond', c: 'aller' })]);
const dossier = (m, id, texte, cible, p = '') => action('com.elgato.streamdeck.profile.openchild', null, null, { ProfileUUID: cible.toLowerCase() }, [icone(id, { m, t: texte, f: 'triangle', p })]);
const site = (m, id, texte, url) => action('com.elgato.streamdeck.system.website', null, null, { openInBrowser: true, path: url }, [icone(id, { m, t: texte, f: 'carre', c: 'aller' })]);
// Appel en arrière-plan d'un service local (comme les touches du dossier « Jeu ») : aucun navigateur ne s'ouvre.
const appel = (m, id, texte, url, p = '') => action('com.elgato.streamdeck.system.website', null, null, { openInBrowser: false, path: url }, [icone(id, { m, t: texte, f: 'carre', p })]);
// Pause enfant (habillage « papa », 2026-11-08) : le petit mot de l'écran Pause bébé dit où en est le papa (obs/jeu.mjs).
const ENFANT = 'http://127.0.0.1:21311/papa/enfant?statut=';
function pageEnfant() {
  const m = 'latshow';
  return {
    '0,0': retour(m),
    '1,0': appel(m, 'enfant-histoire', 'Une\nhistoire', `${ENFANT}histoire`, 'la dernière'),
    '2,0': appel(m, 'enfant-eau', 'Verre\nd’eau', `${ENFANT}eau`),
    '3,0': appel(m, 'enfant-calin', 'Câlin', `${ENFANT}calin`),
    '4,0': appel(m, 'enfant-dort', 'Il dort !', `${ENFANT}dort`),
    '0,1': appel(m, 'enfant-aucun', 'Effacer', `${ENFANT}aucun`, 'le petit mot'),
  };
}
// Script PowerShell de ce dossier, sans fenêtre (conhost --headless : ni console ni Terminal qui clignote).
// L'action « Ouvrir » prend le programme entre guillemets, puis ses arguments.
const commande = (m, id, texte, p, script, args = '') => action('com.elgato.streamdeck.system.open', null, null,
  { path: `"${CONHOST}" --headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${path.join(ICI, script)}"${args ? ' ' + args : ''}` }, [icone(id, { m, t: texte, f: 'losange', p })]);
// Raccourci affiché sous le nom (F1…F8 des lives) ; les scènes du Plateau n'en ont pas.
// Une couleur par fonction (streamdeck/icone.html, 2026-12-28) : les écrans qui coupent le micro sont ambre.
const scene = (m, sc) => { const p = (sc.touche ?? '').replace('Ctrl+Alt+', ''); const c = sc.micro_coupe ? { c: 'pause' } : {}; return action('com.elgato.obsstudio.scene', 'Scene', OBS, { scene: sc.nom, target: 'program' },
  [icone(`scene-${m}-${sc.id}-${sc.nom}-on`, { m, t: sc.nom, e: 'actif', p, ...c }), icone(`scene-${m}-${sc.id}-${sc.nom}`, { m, t: sc.nom, p, ...c })], 1); };
const enregistrer = (m) => action('com.elgato.obsstudio.record', 'Record', OBS, { isInMultiAction: false }, [icone(`enreg-${m}-on`, { m, t: 'Enreg.\nen cours', e: 'actif', f: 'rond', c: 'direct' }), icone(`enreg-${m}`, { m, t: 'Enregis-\ntrer', f: 'rond', c: 'direct' })], 1);
const direct = (m) => action('com.elgato.obsstudio.stream', 'Stream', OBS, { isInMultiAction: false, longpress: true }, [icone(`live-${m}-on`, { m, t: 'En\ndirect', e: 'actif', f: 'triangle', p: 'appui long', c: 'direct' }), icone(`live-${m}`, { m, t: 'Live', f: 'triangle', p: 'appui long', c: 'direct' })], 1);
const muet = (m, id, source, texte, coupe) => action('com.elgato.obsstudio.mixeraudio', 'Mixer Audio', OBS, { source, type: 'mute', mode: 'toggle', isInMultiAction: false },
  [icone(`${id}-${m}`, { m, t: texte, f: 'rond', c: 'son' }), icone(`${id}-${m}-coupe`, { m, t: coupe, e: 'actif', f: 'rond', c: 'son' })]);
function charger(m, seance, t = 'Charger\nla séance') {
  const p = { dev: 'linedev', plateau: 'Tournage' }[seance.id] ?? 'Latshow';
  const routine = action('com.elgato.streamdeck.multiactions.routine', null, null, {}, [icone(`charger-${seance.id}`, { m, t, f: 'losange', p })]);
  const pas = (a) => { const { _images, ...propre } = a; propre.States = [{}, {}]; return { Actions: [propre] }; };
  routine.Actions = [
    pas(action('com.elgato.obsstudio.profile', 'Profile', OBS, { profile: seance.profil }, [], 1)),
    pas(action('com.elgato.obsstudio.scenecollection', 'Scene Collection', OBS, { collection: seance.nom }, [], 1)),
  ];
  return routine;
}

function pageSeance(seance) {
  const m = seance.marque;
  const sc = Object.fromEntries(seance.scenes.map((s) => [s.id, s]));
  const son = seance.id === 'gaming' ? ['Capture du jeu', 'Son du\njeu', 'Jeu\ncoupé'] : ['Son du PC', 'Son du\nPC', 'Son PC\ncoupé'];
  // Gaming (2026-12-28, casque VR) : « Jeu VR » à côté de « Jeu », « Jeu sans caméra » dessous ; « Charger la séance » passe
  // sur la page Live, sous le dossier Gaming. Aucune autre touche ne bouge d'une séance à l'autre.
  const [aCote, enDessous] = sc.vr ? [scene(m, sc.vr), scene(m, sc.secondaire)] : [scene(m, sc.secondaire), charger(m, seance)];
  return {
    '0,0': retour(m), '1,0': scene(m, sc.demarrage), '2,0': scene(m, sc.principal), '3,0': aCote, '4,0': scene(m, sc.discussion),
    '0,1': enDessous, '1,1': scene(m, sc.pause), '2,1': scene(m, sc['pause-bebe']), '3,1': scene(m, sc.souci),
    '4,1': sc['fin-jeu'] ? dossier(m, `dossier-fins-${m}`, 'Fin', PAGES.fins, '2 choix') : scene(m, sc.fin),
    '0,2': muet(m, 'micro', 'Micro', 'Micro', 'Micro\ncoupé'), '1,2': muet(m, seance.id === 'gaming' ? 'son-jeu' : 'son', son[0], son[1], son[2]), // une image chacun : le gaming affichait « Son du PC »
    '2,2': action('com.elgato.obsstudio.replaybuffer.save', 'Replay Buffer Save', OBS, { isInMultiAction: false }, [icone(`garder-${m}`, { m, t: 'Garder\n60 s', f: 'losange', p: 'moment fort', c: 'direct' })]),
    '3,2': enregistrer(m),
    '4,2': direct(m),
  };
}

// Dossier « Fin » du gaming (2026-12-28, demande du client : « une fin en jeu », en plus de l'autre) : les quinze touches
// de la page étaient prises. Le micro, le son du jeu, l'enregistrement et le live y sont à la même place que sur la page.
function pageFins(seance) {
  const m = seance.marque;
  const page = pageSeance(seance);
  const sc = Object.fromEntries(seance.scenes.map((s) => [s.id, s]));
  return { '0,0': retour(m), '1,0': scene(m, sc.fin), '2,0': scene(m, sc['fin-jeu']), '0,2': page['0,2'], '1,2': page['1,2'], '3,2': page['3,2'], '4,2': page['4,2'] };
}

// Page « Roblox » (2026-11-03) : Création de jeu (2026-11-05) et ses deux écrans en haut, puis le jeu, la page web, les
// scènes du live, micro, enregistrement et live. Souci technique reste sur Ctrl+Alt+F7 (15 touches seulement) ;
// « Charger la séance » est sur la page Live (« Charger Roblox »), pour laisser la place à Création de jeu.
function pageRoblox(seance) {
  const m = seance.marque;
  const sc = Object.fromEntries(seance.scenes.map((s) => [s.id, s]));
  return {
    '0,0': retour(m), '1,0': scene(m, sc.demarrage), '2,0': scene(m, sc.creation), '3,0': scene(m, sc.studio), '4,0': scene(m, sc.forge),
    '0,1': scene(m, sc.principal), '1,1': scene(m, sc.web), '2,1': scene(m, sc.secondaire), '3,1': scene(m, sc.discussion), '4,1': scene(m, sc.pause),
    '0,2': muet(m, 'micro', 'Micro', 'Micro', 'Micro\ncoupé'), '1,2': scene(m, sc.fin), '2,2': scene(m, sc['pause-bebe']),
    '3,2': enregistrer(m),
    '4,2': direct(m),
  };
}

// Page « Plateau » (tournages face caméra et vidéos d'explication, 2026-10-14) : ses quatre scènes, le micro, l'enregistrement.
// La webcam s'enregistre à part d'elle-même dès que l'enregistrement d'OBS tourne.
function pagePlateau(plateau) {
  const m = 'linedev';
  const sc = Object.fromEntries(plateau.scenes.map((s) => [s.id, s]));
  return {
    '0,0': retour(m), '1,0': scene(m, sc.plateau), '2,0': scene(m, sc['web-camera']), '3,0': scene(m, sc['code-camera']), '4,0': scene(m, sc.ecran),
    '0,1': charger(m, { id: 'plateau', nom: plateau.nom, profil: plateau.profil }),
    '0,2': muet(m, 'micro', 'Micro', 'Micro', 'Micro\ncoupé'), '3,2': enregistrer(m),
  };
}

const PAGES = { racine: uuidDe('racine'), gaming: uuidDe('gaming'), montage: uuidDe('montage'), dev: uuidDe('dev'), roblox: uuidDe('roblox'), plateau: uuidDe('plateau'), enfant: uuidDe('enfant'), fins: uuidDe('fins'), sites: uuidDe('sites') };
// Dossier « Jeu » (score et bannière du jeu) : posé hors de ce script le 2026-10-30, sa page n'est pas réécrite ici.
const PAGE_SCORE = 'D639557F-51F6-4AC8-BE52-3ADBF658F194';
function construire() {
  const seance = (id) => conf.seances.find((s) => s.id === id);
  // Page Live rangée par moment (2026-12-28, demande du client : « plus facile à utiliser ») : en haut je choisis mon live,
  // au milieu je prépare (chaque « Charger » sous son dossier), en bas ce qui sert pendant.
  const pages = { [PAGES.racine]: {
    '0,0': retour('latshow'),
    '1,0': dossier('latshow', 'dossier-gaming', 'Gaming', PAGES.gaming, 'jeu et VR'),
    '2,0': dossier('latshow', 'dossier-roblox', 'Roblox', PAGES.roblox, 'Twitch + YT'),
    '3,0': dossier('latshow', 'dossier-montage', 'Montage', PAGES.montage, 'Twitch + YT'),
    '4,0': dossier('linedev', 'dossier-dev', 'Dev', PAGES.dev, 'YouTube'),
    '0,1': commande('latshow', 'ouvrir-applis', 'Ouvrir\nles applis', 'avant le live', 'lancer-applis.ps1'),
    '1,1': charger('latshow', seance('gaming'), 'Charger\nGaming'),
    '2,1': charger('latshow', seance('roblox'), 'Charger\nRoblox'),
    '3,1': dossier('linedev', 'dossier-plateau', 'Plateau', PAGES.plateau, 'Tournage'),
    '4,1': site('latshow', 'site-cockpit', 'Cockpit\nLive', 'http://localhost:3000/live'),
    '0,2': dossier('latshow', 'dossier-score', 'Score\ndu jeu', PAGE_SCORE, 'et bannière'),
    '1,2': dossier('latshow', 'dossier-enfant', 'Pause\nenfant', PAGES.enfant, 'le petit mot'),
    '2,2': site('latshow', 'site-twitch', 'Twitch\ntableau', 'https://dashboard.twitch.tv/u/latshow/stream-manager'),
    '3,2': site('latshow', 'site-yt-latshow', 'YouTube\nLatshow', 'https://studio.youtube.com/channel/UCDMQOxCe9IdkQlsuuSQwXhg/livestreaming'),
    '4,2': dossier('latshow', 'dossier-sites', 'Autres\nsites', PAGES.sites, 'linedev, dons'),
  } };
  pages[PAGES.sites] = {
    '0,0': retour('latshow'),
    '1,0': site('linedev', 'site-yt-linedev', 'YouTube\nlinedev', 'https://studio.youtube.com/channel/UCxzv_XUVN-bGx9FCZNIxetA/livestreaming'),
    '2,0': site('latshow', 'site-se', 'Stream\nElements', 'https://streamelements.com/dashboard'),
  };
  pages[PAGES.enfant] = pageEnfant();
  for (const s of conf.seances) pages[PAGES[s.id]] = s.ecrans ? pageRoblox(s) : pageSeance(s);
  const avecFins = conf.seances.find((s) => s.scenes.some((x) => x.id === 'fin-jeu'));
  if (avecFins) pages[PAGES.fins] = pageFins(avecFins);
  if (conf.plateau) pages[PAGES.plateau] = pagePlateau(conf.plateau);
  return pages;
}

function trouverProfil() {
  const base = path.join(SD, 'ProfilesV3');
  const profils = fs.readdirSync(base).filter((d) => d.endsWith('.sdProfile'));
  if (profils.length !== 1) throw new Error(`${profils.length} profils Stream Deck : je ne sais pas lequel compléter`);
  const dir = path.join(base, profils[0]);
  const man = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  return { dir, accueil: man.Pages.Pages[0].toUpperCase() };
}

function chargerModeles(dir) {
  for (const p of fs.readdirSync(path.join(dir, 'Profiles'))) {
    const f = path.join(dir, 'Profiles', p, 'manifest.json');
    if (!fs.existsSync(f)) continue;
    for (const a of Object.values(JSON.parse(fs.readFileSync(f, 'utf8')).Controllers?.[0]?.Actions || {})) if (!modeles[a.UUID]) modeles[a.UUID] = { Plugin: a.Plugin, Name: a.Name };
  }
}

const enCours = () => { try { return execFileSync('tasklist', ['/FI', 'IMAGENAME eq StreamDeck.exe'], { encoding: 'utf8' }).includes('StreamDeck.exe'); } catch { return false; } };
const pause = (ms) => execFileSync('powershell', ['-NoProfile', '-Command', `Start-Sleep -Milliseconds ${ms}`]);
function poserImages(pdir, a) {
  fs.mkdirSync(path.join(pdir, 'Images'), { recursive: true });
  for (const img of a._images) fs.copyFileSync(path.join(ICONES, img + '.png'), path.join(pdir, 'Images', imageDe(img)));
  const { _images, ...propre } = a;
  return propre;
}

// ---------- Programme ----------
const { dir, accueil } = trouverProfil();
chargerModeles(dir);
const toutes = construire();
const pages = ACCUEIL_SEUL ? {} : toutes;
const entree = dossier('latshow', 'entree-live', 'Live', PAGES.racine, 'Gaming · Dev');
// Outils hors live, à côté de la touche Live sur la page d'accueil (2026-12-07) : ouverts une seule fois (lancer-outil.ps1).
const outilsAccueil = {
  '1,0': commande('linedev', 'outil-transfert', 'Envoi\niPhone', 'les rushs', 'lancer-outil.ps1', '-Outil transfert'),
  '2,0': commande('linedev', 'outil-apprentissage', 'Mon\nlivre', 'apprentissage', 'lancer-outil.ps1', '-Outil apprentissage'),
  // Demande du client, 2026-12-23 : « un bouton pour lancer le cockpit directement ».
  '3,0': commande('linedev', 'outil-cockpit', 'Cockpit', 'Pilotage', 'lancer-outil.ps1', '-Outil cockpit'),
};
rendreIcones();
for (const [uuid, touches] of Object.entries(pages)) console.log(uuid.slice(0, 8), Object.keys(touches).length, 'touches :', Object.values(touches).map((a) => a._images[a._images.length - 1]).join(', '));
if (!ECRIRE) { console.log('[simulation] rien n’est écrit dans le Stream Deck (ajoute --ecrire)'); process.exit(0); }

const accueilMan = path.join(dir, 'Profiles', accueil, 'manifest.json');
const am = JSON.parse(fs.readFileSync(accueilMan, 'utf8'));
const case00 = am.Controllers[0].Actions['0,0'];
if (case00 && case00.Settings?.ProfileUUID !== PAGES.racine.toLowerCase()) throw new Error('La case en haut à gauche de la page d’accueil est prise : je ne l’écrase pas');
for (const [pos, a] of Object.entries(outilsAccueil)) {
  const prise = am.Controllers[0].Actions[pos];
  if (prise && !(prise.UUID === a.UUID && String(prise.Settings?.path ?? '').includes('lancer-outil.ps1'))) throw new Error(`La case ${pos} de la page d’accueil est prise : je ne l’écrase pas`);
}

// Le logiciel se réduit près de l'horloge au lieu de quitter : arrêt forcé (il enregistre chaque modification au fil de l'eau).
if (enCours()) { execFileSync('taskkill', ['/F', '/IM', 'StreamDeck.exe'], { stdio: 'ignore' }); for (let i = 0; i < 20 && enCours(); i++) pause(500); pause(3000); }
if (enCours()) throw new Error('Le logiciel Stream Deck ne se ferme pas : rien n’est écrit');

const sauvegarde = path.join(SD, '_sauvegarde_live', new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'));
fs.mkdirSync(sauvegarde, { recursive: true });
fs.cpSync(dir, path.join(sauvegarde, path.basename(dir)), { recursive: true });
console.log('profil sauvegardé dans', sauvegarde);

// Touches posées sur nos pages par quelqu'un d'autre (dossier « Jeu » de la page Live, 2026-10-30) : gardées avec leurs
// images. Sans ça, régénérer les effaçait et le logiciel supprimait ensuite la page qu'elles ouvraient (2026-11-03).
function touchesEnPlus(pdir, touches) {
  try {
    const avant = JSON.parse(fs.readFileSync(path.join(pdir, 'manifest.json'), 'utf8')).Controllers[0].Actions;
    return Object.entries(avant).filter(([pos]) => !touches[pos]).map(([pos, a]) => [pos, a,
      (a.States ?? []).map((s) => s.Image).filter(Boolean).map((img) => [img, fs.readFileSync(path.join(pdir, img))])]);
  } catch { return []; }
}
for (const [uuid, touches] of Object.entries(pages)) {
  const pdir = path.join(dir, 'Profiles', uuid);
  const gardees = touchesEnPlus(pdir, touches);
  fs.rmSync(pdir, { recursive: true, force: true });
  const actions = {};
  for (const [pos, a] of Object.entries(touches)) actions[pos] = poserImages(pdir, a);
  for (const [pos, a, images] of gardees) {
    for (const [img, contenu] of images) { fs.mkdirSync(path.dirname(path.join(pdir, img)), { recursive: true }); fs.writeFileSync(path.join(pdir, img), contenu); }
    actions[pos] = a;
    console.log(`touche gardée en ${pos} : ${a.UUID}`);
  }
  fs.writeFileSync(path.join(pdir, 'manifest.json'), JSON.stringify({ Controllers: [{ Actions: actions, Type: 'Keypad' }], Icon: '', Name: '' }));
}
am.Controllers[0].Actions['0,0'] = poserImages(path.join(dir, 'Profiles', accueil), entree);
for (const [pos, a] of Object.entries(outilsAccueil)) am.Controllers[0].Actions[pos] = poserImages(path.join(dir, 'Profiles', accueil), a);
fs.writeFileSync(accueilMan, JSON.stringify(am));
console.log('pages écrites ; touche Live posée en haut à gauche de la page d’accueil, Envoi iPhone, Mon livre et Cockpit à côté');
// Par l'Explorateur, comme un double-clic : lancé d'ici, le logiciel garderait les variables de la session de Claude et les
// passerait à tout ce que ses touches ouvrent, cockpit compris (2026-12-23).
spawn('explorer.exe', [LOGICIEL], { detached: true, stdio: 'ignore' }).unref();
console.log('logiciel Stream Deck relancé');
