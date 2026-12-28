// Génère les collections de scènes OBS des lives à partir de obs/seances.json.
//
//   node obs/generer.mjs            simulation : ce qui serait écrit
//   node obs/generer.mjs --ecrire   écrit Live_Gaming.json, Live_Montage.json, Live_Dev.json, Live_Roblox.json et Plateau.json (tournage)
//                                   dans %APPDATA%\obs-studio\basic\scenes\ (ancienne version sauvegardée à côté)
//   … --ecrire --seulement roblox   seulement ces collections (identifiants séparés par des virgules)
//   … --ecrire --ajouter            n'ajoute que les scènes et sources absentes, et remet au goût du jour l'habillage
//                                   (transition, style du chat, place des alertes, micro absent des scènes « micro_coupe ») : tout ce que le
//                                   client a réglé ou ajouté lui-même dans OBS reste tel quel (2026-12-28)
//
// Les réglages des périphériques (caméra MX Brio et sa correction couleur, micro FIFINE, jeu, fenêtre, Discord, chat)
// sont repris de la collection de référence (Plateau, celle où la caméra a été réglée) : on ne les réinvente pas.
// Un fichier de collection actuellement ouvert dans OBS n'est jamais réécrit (OBS l'écraserait en quittant).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { collectionOuverte } from './obs-websocket.mjs';
import { rectAlerte } from '../alertes/place.mjs';
import { adresseChat, cssChat } from './chat.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.resolve(ICI, '..');
const SCENES_OBS = path.join(process.env.APPDATA, 'obs-studio', 'basic', 'scenes');
// Réglages des périphériques (caméra, micro, jeu, fenêtre, Discord, chat) : copie de l'ancienne collection Plateau,
// retirée d'OBS le 2026-10-07 et gardée hors de sa liste pour servir de référence.
const REFERENCE = path.join(SCENES_OBS, '_archives_live', 'Plateau_reference.json');
const ECRIRE = process.argv.includes('--ecrire');

const conf = JSON.parse(fs.readFileSync(path.join(ICI, 'seances.json'), 'utf8'));
const ref = JSON.parse(fs.readFileSync(REFERENCE, 'utf8'));
const [W, H] = conf.canevas.obs;
const [MW, MH] = conf.canevas.maquette;
const K = W / MW; // 4/3
const CANEVAS = '6c69626f-6273-4c00-9d88-c5136d61696e'; // canevas principal d'OBS
const VERSION = ref.sources[0]?.prev_ver ?? 537001986;
const OVERLAYS = path.join(RACINE, 'overlays').replaceAll('\\', '/');
const MUSIQUE = path.join(RACINE, 'musique').replaceAll('\\', '/');
const TRANSITIONS = path.join(RACINE, 'transitions').replaceAll('\\', '/');
const ALERTES = path.join(RACINE, 'alertes').replaceAll('\\', '/');

// Image verticale TikTok (2026-10-08) : canevas du module Aitum Vertical, envoyé à TikTok LIVE Studio par la caméra
// virtuelle. Une scène verticale par vue ; chaque scène principale y est reliée (réglage « canvas » de la scène,
// lu par Aitum) : le Stream Deck change les deux images d'un seul appui.
const VERT = conf.vertical;
const [VW, VH] = VERT.canevas;
const CANEVAS_VERTICAL = 'Aitum Vertical'; // nom cherché par le module
const ALIGNEMENT = { centre: 0, gauche: 1 }; // OBS_ALIGN_LEFT = 1 (centré en hauteur)
// Piste audio TikTok : le mix du live plus les alertes TikTok, moins les alertes Twitch / YouTube. Le module Audio
// Monitor l'envoie au câble VB-CABLE, que TikTok LIVE Studio prend comme micro (obs/regie.mjs son-tiktok).
const BIT_TIKTOK = 1 << (VERT.piste_son - 1);
// Pistes audio d'OBS (l'enregistrement garde les pistes 1 à 4, RecTracks=15 dans les profils) : 1 = le mélange du live
// (Twitch, YouTube), 2 = ta voix seule, 3 = le jeu ou la fenêtre seuls, 4 = Discord seul, 6 = TikTok. La session Montage
// sépare voix, jeu et amis grâce aux pistes 2 à 4 ; toutes cochées depuis la refonte du 2026-10-07 (mixers 255), elles
// mélangeaient tout (signalé le 2026-10-12). Musique et alertes ne vont jamais sur une piste isolée.
const piste = (n) => 1 << (n - 1);
const PISTES = {
  micro: piste(1) | piste(2) | BIT_TIKTOK, // 35
  capture: piste(1) | piste(3) | BIT_TIKTOK, // 37 : le jeu (gaming) ou la fenêtre (montage, dev)
  discord: piste(1) | piste(4) | BIT_TIKTOK, // 41
  musique: piste(1) | BIT_TIKTOK,
  alertes: piste(1), // alertes Twitch / YouTube : ni sur TikTok, ni sur les pistes isolées
};
// Périphériques choisis dans la régie (obs/peripheriques.json, écrit par obs/regie.mjs) : ils priment sur la référence.
const PERIPHERIQUES = (() => { try { return JSON.parse(fs.readFileSync(path.join(ICI, 'peripheriques.json'), 'utf8')); } catch { return {}; } })();

// Transition de scène « Le disque » (habillage « vinyle », 2026-12-28) : vidéo transparente rendue par
// transitions/rendre_disque.mjs, une par univers. OBS change de scène à 620 ms, quand le disque couvre tout l'écran (opaque
// de 400 à 930 ms). Son du diamant dans le live et dans le casque (2) ; décodage logiciel (le décodage matériel du VP9 perd
// la transparence).
const TRANSITION = 'Le disque';
const ANCIENNES_TRANSITIONS = ['Coup de moustache', 'Tuiles 3D'];
// L'univers d'une séance (ambiance des écrans, transition, chat) : le montage est un live Latshow, comme le gaming.
const UNIVERS = { gaming: 'gaming', montage: 'gaming', dev: 'dev', roblox: 'roblox' };
const universDe = (seance) => {
  const u = UNIVERS[seance.id];
  if (!u) throw new Error(`Séance « ${seance.id} » sans univers : l'ajouter à UNIVERS dans obs/generer.mjs.`);
  return u;
};
const transition = (seance) => ({
  name: TRANSITION, id: 'obs_stinger_transition',
  settings: { path: `${TRANSITIONS}/transition_${universDe(seance)}_vinyle.webm`, tp_type: 0, transition_point: 620,
    audio_monitoring: 2, audio_fade_style: 1, hw_decode: false, preload: false },
});

const refSource = (nom) => {
  const s = ref.sources.find((x) => x.name === nom);
  if (!s) throw new Error(`Source « ${nom} » absente de la collection de référence ${REFERENCE}`);
  return structuredClone(s);
};

// « Ctrl+Alt+F1 » -> combinaison OBS
function touche(texte) {
  const morceaux = texte.split('+');
  const k = morceaux.pop();
  return { control: morceaux.includes('Ctrl'), alt: morceaux.includes('Alt'), shift: morceaux.includes('Maj') || morceaux.includes('Shift'), command: false, key: `OBS_KEY_${k.toUpperCase()}` };
}

const vide = () => ({ 'libobs.mute': [], 'libobs.unmute': [], 'libobs.push-to-mute': [], 'libobs.push-to-talk': [] });
function source(nom, id, settings, extra = {}) {
  return {
    prev_ver: VERSION, name: nom, uuid: crypto.randomUUID(), id, versioned_id: extra.versioned_id ?? id, settings,
    mixers: extra.mixers ?? 255, sync: extra.sync ?? 0, flags: extra.flags ?? 0, volume: extra.volume ?? 1, balance: 0.5,
    enabled: true, muted: false, 'push-to-mute': false, 'push-to-mute-delay': 0, 'push-to-talk': false, 'push-to-talk-delay': 0,
    hotkeys: extra.hotkeys ?? vide(), deinterlace_mode: 0, deinterlace_field_order: 0, monitoring_type: extra.monitoring ?? 0, private_settings: {},
    ...(extra.filters ? { filters: extra.filters } : {}),
  };
}
function filtre(nom, id, versioned, settings, enabled = true) {
  return { prev_ver: VERSION, name: nom, uuid: crypto.randomUUID(), id, versioned_id: versioned, settings, mixers: 0, sync: 0, flags: 0, volume: 1, balance: 0.5, enabled, muted: false, 'push-to-mute': false, 'push-to-mute-delay': 0, 'push-to-talk': false, 'push-to-talk-delay': 0, hotkeys: {}, deinterlace_mode: 0, deinterlace_field_order: 0, monitoring_type: 0, private_settings: {} };
}
// Baisse un son (jeu, son du PC) quand le micro parle : compresseur déclenché par le micro.
const attenuation = () => filtre('Baisse quand tu parles', 'compressor_filter', 'compressor_filter', { ratio: 4, threshold: -32, attack_time: 10, release_time: 400, output_gain: 0, sidechain_source: 'Micro' });
const CSS_BASE = 'body{background-color:rgba(0,0,0,0);margin:0;overflow:hidden}';
const COULEUR_NEUTRE = 0xffffffff; // multiplication par le blanc : ni rouge, ni vert, ni bleu retiré

// ---------- Sources partagées d'une collection ----------
// Caméra MX Brio avec ses réglages de référence ; `reglages` et `enregistrement` les complètent (Plateau en 4K).
function cameraReference(reglages = {}, enregistrement = {}) {
  const camRef = refSource('Périphérique de capture vidéo');
  const couleur = (camRef.filters || []).find((f) => f.id === 'color_filter');
  const enreg = (camRef.filters || []).find((f) => f.id === 'source_record_filter');
  return source('Caméra', 'dshow_input', { ...camRef.settings, ...reglages }, {
    mixers: camRef.mixers, versioned_id: camRef.versioned_id,
    filters: [
      // Couleurs neutres (2026-10-08, le client se trouvait « un peu jaune ») : le réglage de Plateau multipliait le bleu
      // par 0,89 ; mesuré sur le mur blanc, la caméra est neutre d'elle-même. On garde gamma, contraste et saturation.
      ...(couleur ? [filtre('Couleurs', couleur.id, couleur.versioned_id, { ...couleur.settings, color_multiply: COULEUR_NEUTRE })] : []),
      // Enregistrement séparé de la webcam pendant le live (module Source Record, réglages de Plateau) : voulu par le client.
      ...(enreg ? [filtre('Enregistrement caméra', enreg.id, enreg.versioned_id, { ...enreg.settings, ...enregistrement }, true)] : []),
    ],
    hotkeys: {},
  });
}
// Micro choisi dans la régie (obs/regie.mjs micro …, page Live du cockpit), sinon celui de la référence.
function microReference() {
  const micRef = refSource('Capture audio (entrée)');
  return { micRef, reglages: PERIPHERIQUES.micro?.id ? { ...micRef.settings, device_id: PERIPHERIQUES.micro.id } : micRef.settings };
}

// Discord : les voix des amis ramenées au même niveau, sans les faire baisser quand tu parles.
function sourceDiscord() {
  return source('Discord', 'wasapi_process_output_capture', refSource('Discord').settings, { volume: 0.85, mixers: PISTES.discord, filters: [
    filtre('Compresseur', 'compressor_filter', 'compressor_filter', { ratio: 3, threshold: -24, attack_time: 6, release_time: 80, output_gain: 2 }),
    filtre('Limiteur', 'limiter_filter', 'limiter_filter', { threshold: -3, release_time: 60 })] });
}

// « Écran du moment » (live Roblox) : une scène qui contient tous les écrans, un seul visible, celui de la dernière scène
// d'écran montrée (obs/ecran.lua). Le Face à face et l'image TikTok la montrent : ils suivent l'écran choisi au Stream Deck.
const NOM_SCENE_ECRAN = 'Écran du moment';
function sceneEcran(captures) {
  const items = captures.map((c, i) => ({ ...element(c, i + 1, [0, 0, MW, MH], 'interieur'), visible: i === 0 }));
  const hk = { 'OBSBasic.SelectScene': [] };
  for (const it of items) { hk[`libobs.show_scene_item.${it.id}`] = []; hk[`libobs.hide_scene_item.${it.id}`] = []; }
  return { ...source(NOM_SCENE_ECRAN, 'scene', { id_counter: items.length, custom_size: false, items }, { mixers: 0, hotkeys: hk }), canvas_uuid: CANEVAS };
}

// « Vue du casque » (2026-12-28) : une scène qui ne contient que la source « Casque VR » (module OpenVR Capture), pour que
// Jeu VR, l'image TikTok et son reflet montrent le même cadrage. L'image de l'œil est presque carrée : elle remplit le
// rectangle « vue » de la séance (plus grand que l'écran = zoom), ce que la scène rogne à ses bords. obs/vr.lua n'affiche la
// source que si SteamVR tourne : sans lui, elle fait tomber OBS à 50 images par seconde.
const NOM_SCENE_CASQUE = 'Vue du casque';
function sceneCasque(casque, vue) {
  const items = [{ ...element(casque, 1, vue, 'exterieur'), visible: false }];
  return { ...source(NOM_SCENE_CASQUE, 'scene', { id_counter: 1, custom_size: false, items }, { mixers: 0, hotkeys: { 'OBSBasic.SelectScene': [], 'libobs.show_scene_item.1': [], 'libobs.hide_scene_item.1': [] } }), canvas_uuid: CANEVAS };
}

// Webcam des lives (2026-12-19, bloc enregistrement_webcam_live) : HEVC qualité constante, 30 i/s. « preset2 » est la clé
// lue par l'encodeur NVENC d'OBS ; « preset » reste pour l'affichage du module Source Record.
const WEBCAM_LIVE = conf.enregistrement_webcam_live;
const ENREGISTREMENT_WEBCAM_LIVE = { encoder: WEBCAM_LIVE.encodeur, rate_control: 'CQP', cqp: WEBCAM_LIVE.cqp,
  preset: WEBCAM_LIVE.preset, preset2: WEBCAM_LIVE.preset, keyint_sec: WEBCAM_LIVE.image_cle_s,
  frame_rate_divisor: WEBCAM_LIVE.diviseur_images, path: WEBCAM_LIVE.dossier };

function sourcesCommunes(seance) {
  const camera = cameraReference({}, ENREGISTREMENT_WEBCAM_LIVE);
  const { micRef, reglages: micReglages } = microReference();
  const micro = source('Micro', 'wasapi_input_capture', micReglages, {
    mixers: PISTES.micro, sync: micRef.sync, flags: micRef.flags,
    filters: [
      // Chaîne voix : bruit de fond retiré, silences adoucis (clavier), un peu moins de grave et plus de clarté,
      // niveau égalisé, plafond de sécurité. Le micro FIFINE K658 est dynamique : pas besoin d'une porte dure.
      filtre('Réduction du bruit', 'noise_suppress_filter', 'noise_suppress_filter_v2', { method: 'rnnoise' }),
      filtre('Expandeur', 'expander_filter', 'expander_filter', { presets: 'expander', ratio: 3, threshold: -42, attack_time: 10, release_time: 120, output_gain: 0, detector: 'RMS' }),
      filtre('Égaliseur', 'basic_eq_filter', 'basic_eq_filter', { low: -2, mid: 0, high: 1.5 }),
      filtre('Compresseur', 'compressor_filter', 'compressor_filter', { ratio: 3, threshold: -20, attack_time: 5, release_time: 80, output_gain: 4 }),
      filtre('Limiteur', 'limiter_filter', 'limiter_filter', { threshold: -1.5, release_time: 60 }),
    ],
    hotkeys: { 'libobs.mute': [touche(conf.raccourcis_communs.micro_couper)], 'libobs.unmute': [touche(conf.raccourcis_communs.micro_retablir)], 'libobs.push-to-mute': [], 'libobs.push-to-talk': [] },
  });

  const s = { camera, micro };
  if (seance.ecrans) {
    // Live Roblox (2026-11-03) : une capture de fenêtre par écran (jeu, Studio, outil, navigateur), jamais l'écran entier.
    // Capture Windows (method 2) : Roblox, Qt et Chromium y sont nets ; le son vient de la seule fenêtre montrée.
    for (const e of seance.ecrans) {
      s[`ecran:${e.id}`] = source(`Capture — ${e.nom}`, 'window_capture', { window: e.fenetre, method: 2, priority: 2, cursor: e.curseur, client_area: true, capture_audio: true }, {
        volume: e.id === 'roblox' ? 0.32 : 0.5, mixers: PISTES.capture, hotkeys: {},
        filters: [attenuation(), filtre('Limiteur', 'limiter_filter', 'limiter_filter', { threshold: -6, release_time: 60 })],
      });
    }
    s.capture = sceneEcran(seance.ecrans.map((e) => s[`ecran:${e.id}`]));
    s.discord = sourceDiscord();
  } else if (seance.id === 'gaming') {
    // N'importe quel jeu en plein écran (sans bordure compris) : la référence visait la fenêtre de How to Fish, et chaque
    // régénération écrasait le jeu choisi dans OBS (No Man's Sky, constaté le 2026-10-12).
    const { window: _fenetre, ...jeuRef } = refSource('Capture de jeu').settings;
    s.capture = source('Capture du jeu', 'game_capture', { ...jeuRef, capture_mode: 'any_fullscreen', capture_audio: true, anti_cheat_hook: true }, { volume: 0.32, mixers: PISTES.capture, hotkeys: { ...vide(), hotkey_start: [], hotkey_stop: [] },
      filters: [attenuation(), filtre('Limiteur', 'limiter_filter', 'limiter_filter', { threshold: -6, release_time: 60 })] });
    s.discord = sourceDiscord();
    if (seance.vr) {
      s.casque = source('Casque VR', 'openvr_capture', { righteye: seance.vr.oeil !== 'gauche', aspect_ratio: -1, scale_factor: 1, x_offset: 0, y_offset: 0 }, { mixers: 0, hotkeys: {} });
      s['ecran:vr'] = sceneCasque(s.casque, seance.vr.vue);
      // Le module ne prend que l'image. Le son vient du programme du jeu (choisi par obs/vr.lua) : il joue dans le casque.
      s.sonVr = source('Son du jeu VR', 'wasapi_process_output_capture', { window: '', priority: 2 }, { volume: 0.32, mixers: PISTES.capture, hotkeys: vide(),
        filters: [attenuation(), filtre('Limiteur', 'limiter_filter', 'limiter_filter', { threshold: -6, release_time: 60 })] });
    }
  } else {
    const fen = refSource('Fenettre');
    // Le son vient de la fenêtre capturée seulement (Premiere, l'éditeur, la page montrée), comme le jeu en gaming :
    // Spotify, une vidéo dans un autre navigateur ou une notification ne partent jamais en live (demande du client,
    // 2026-10-08). Remplace « Son du PC », qui captait tout ce que jouait Windows.
    s.capture = source('Fenêtre', 'window_capture', { ...fen.settings, method: 2, cursor: true, client_area: true, capture_audio: true }, {
      volume: 0.5, mixers: PISTES.capture, hotkeys: {},
      filters: [attenuation(), filtre('Limiteur', 'limiter_filter', 'limiter_filter', { threshold: -6, release_time: 60 })],
    });
  }
  // Son des alertes : passé par OBS (sinon les spectateurs ne l'entendent pas) et écouté dans le casque (2 = écoute et sortie).
  // Taille de la page StreamElements (1920×1080), étirée sur tout le canevas dans les scènes : en 2560×1440, la page
  // restait collée en haut à gauche et l'alerte paraissait petite et décentrée (constaté le 2026-10-07).
  // Piste 1 seulement : sur TikTok, une alerte Twitch ou YouTube s'entendrait sans s'y voir.
  s.alertes = source('Alertes', 'browser_source', { url: '', width: MW, height: MH, css: CSS_BASE, reroute_audio: true }, { volume: 0.8, monitoring: 2, mixers: PISTES.alertes, hotkeys: { ...vide(), 'ObsBrowser.Refresh': [] } });
  // Latshow diffuse aussi sur YouTube (multistream) : la chaîne YouTube a son propre overlay d'alertes.
  if (seance.marque === 'latshow') s.alertesYoutube = source('Alertes YouTube', 'browser_source', { url: '', width: MW, height: MH, css: CSS_BASE, reroute_audio: true }, { volume: 0.8, monitoring: 2, mixers: PISTES.alertes, hotkeys: { ...vide(), 'ObsBrowser.Refresh': [] } });
  // Alertes TikTok (TikFinity, alertes/tiktok/) dans l'image verticale. Leur son passe par OBS sur la piste TikTok
  // seulement (envoyée à TikTok LIVE Studio par le câble audio, voir obs/regie.mjs), jamais sur Twitch ni YouTube.
  s.alertesTikTok = source('Alertes TikTok', 'browser_source', { is_local_file: true, local_file: `${ALERTES}/tiktok/${seance.marque}.html`,
    width: VW, height: VH, css: CSS_BASE, fps_custom: true, fps: 30, reroute_audio: true, shutdown: false }, { volume: 0.8, monitoring: 2, mixers: BIT_TIKTOK, hotkeys: { ...vide(), 'ObsBrowser.Refresh': [] } });
  return s;
}

const RELANCE = new Set(['demarrage', 'pause', 'pause-bebe', 'souci']); // chronos qui repartent à chaque affichage
// Un habillage s'arrête tant que sa scène est cachée (shutdown) : 16 pages qui tournaient en permanence, dont 7 en
// 2560×1440, chargeaient la carte graphique déjà pleine pendant un live (97 %, 2026-10-13). Rechargé (page locale) au
// changement de scène, pendant la transition. Alertes et chats, eux, tournent toujours (historique des messages).
function overlay(seance, scene) {
  return source(`Habillage — ${scene.nom}`, 'browser_source', {
    is_local_file: true, local_file: `${OVERLAYS}/${scene.overlay}`, width: W, height: H, fps_custom: true, fps: 30,
    restart_when_active: RELANCE.has(scene.id), shutdown: true, reroute_audio: false,
    css: `${CSS_BASE} :root{--seance:${seance.id}}`,
  }, { mixers: 0, hotkeys: { ...vide(), 'ObsBrowser.Refresh': [] } });
}
function overlayVertical(seance, vue, nom) {
  return source(`Habillage TikTok — ${nom}`, 'browser_source', {
    is_local_file: true, local_file: `${OVERLAYS}/${seance.marque}/vertical.html`, width: VW, height: VH, fps_custom: true, fps: 30,
    restart_when_active: RELANCE.has(vue), shutdown: true, reroute_audio: false,
    css: `${CSS_BASE} :root{--seance:${seance.id};--vue:${vue}}`,
  }, { mixers: 0, hotkeys: { ...vide(), 'ObsBrowser.Refresh': [] } });
}
// Morceaux à -18 LUFS, joués à 0,3 (-10,5 dB) : environ -28 LUFS dans le live, nettement sous la voix (0,6 jusqu'au
// 2026-10-16, le client : « les musiques sont trop fortes »).
const VOLUME_MUSIQUE = 0.3;
function musique(cle) {
  const dossier = `${MUSIQUE}/${cle}`;
  return source(`Musique — ${cle.replace('/', ' ')}`, 'vlc_source', {
    playlist: [{ value: dossier, hidden: false, selected: false }], loop: true, shuffle: true, playback_behavior: 'stop_restart', network_caching: 400,
  }, { volume: VOLUME_MUSIQUE, mixers: PISTES.musique, hotkeys: { ...vide(), 'VLC_PLAY_PAUSE': [], 'VLC_RESTART': [], 'VLC_STOP': [], 'VLC_PLAYLIST_NEXT': [], 'VLC_PLAYLIST_PREV': [] } });
}

// ---------- Éléments de scène ----------
// OBS 32 garde aussi chaque position en coordonnées relatives au canevas (origine au centre, unité = demi-hauteur).
// Sans elles, il les calcule au chargement : le canevas vertical n'a pas encore de taille à ce moment-là, et tous ses
// éléments tombaient à NaN (image verticale noire, constaté le 2026-10-08).
function relatif(pos, bounds, [bw, bh]) {
  const u = bh / 2;
  return { scale_ref: { x: bw, y: bh }, pos_rel: { x: (pos.x - bw / 2) / u, y: (pos.y - bh / 2) / u }, scale_rel: { x: 1, y: 1 }, bounds_rel: { x: bounds.x / u, y: bounds.y / u } };
}
function element(src, id, rect, ajustement = 'interieur', { k = K, aligner = 0, canevas = [W, H] } = {}) {
  const base = {
    name: src.name, source_uuid: src.uuid, visible: true, locked: true, rot: 0, align: 5,
    bounds_type: 0, bounds_align: 0, bounds_crop: false, crop_left: 0, crop_top: 0, crop_right: 0, crop_bottom: 0, id,
    group_item_backup: false, pos: { x: 0, y: 0 }, scale: { x: 1, y: 1 }, bounds: { x: 0, y: 0 }, scale_filter: 'disable',
    blend_method: 'default', blend_type: 'normal', show_transition: { duration: 0 }, hide_transition: { duration: 0 }, private_settings: {},
    ...relatif({ x: 0, y: 0 }, { x: 0, y: 0 }, canevas),
  };
  if (!rect) return base; // source plein canevas à sa taille (overlays 2560x1440) ou purement audio
  const [x, y, w, h] = rect;
  const pos = { x: x * k, y: y * k };
  const bounds = { x: w * k, y: h * k };
  const pleinCanevas = pos.x === 0 && pos.y === 0 && bounds.x === canevas[0] && bounds.y === canevas[1];
  return {
    ...base, pos, bounds, ...relatif(pos, bounds, canevas), bounds_align: aligner,
    // intérieur : tout est visible (capture) ; extérieur : remplit le cadre en rognant (caméra) ; étirer : taille exacte (navigateur)
    bounds_type: ajustement === 'exterieur' ? 3 : ajustement === 'etirer' ? 1 : 2, bounds_crop: ajustement === 'exterieur',
    // Caméra et captures sont réduites (1080p dans un cadre de 534 px de haut en Montage) : sans filtre, OBS les échantillonne
    // en bilinéaire et l'image crénelle (« pixelisé », 2026-10-09). « Area » est le filtre d'OBS fait pour réduire. Pas sur
    // une capture plein canevas (le jeu, déjà à la bonne taille) : ce serait un rendu complet de plus à chaque image.
    scale_filter: ajustement === 'etirer' || pleinCanevas ? 'disable' : 'area',
  };
}

// Le chat (Social Stream Ninja, obs/chat.mjs) : une source par disposition, à la taille exacte de son cadre. Une seule
// source de 440 × 840 étirée partout grossissait le texte (× 1,33) et le déformait en Discussion (constaté le 2026-10-09).
const NOMS_CHAT = { attente: 'Chat', discussion: 'Chat — Discussion', colonne: 'Chat — Colonne' };
function cadreChat(cadres, scene) {
  if (scene.id === 'discussion') return ['discussion', cadres['chat.discussion']];
  if (scene.camera === 'colonne') return ['colonne', cadres['chat.colonne']];
  return ['attente', cadres['chat.attente']];
}
function sourceChat(seance, cle, [, , w, h]) {
  return source(NOMS_CHAT[cle], 'browser_source', {
    url: adresseChat(refSource('Social chatting').settings.url, seance.marque), width: Math.round(w * K), height: Math.round(h * K),
    css: `${CSS_BASE} ${cssChat(seance.marque, seance.id)}`, fps_custom: true, fps: 30,
  }, { mixers: 0, hotkeys: { ...vide(), 'ObsBrowser.Refresh': [] } });
}
// L'alerte tombe sur la caméra (choix du client, 2026-12-28 : « sur ma caméra, c'est simple, efficace ») : au-dessus de son bord
// haut quand il y a de la place (« dessus » : en jeu), sinon sur le bas de son image (« bas »). Un écran sans caméra donne
// directement [x, largeur, bas]. Réglé par scène dans seances.json (alertes, vertical.alertes).
function placeAlerte(page, cadres, cleCamera, place) {
  if (Array.isArray(place)) return rectAlerte(page, place);
  const cam = cadres[cleCamera];
  if (!cam || !place) throw new Error(`Place de l'alerte inconnue pour ${cleCamera} : voir « alertes » dans seances.json`);
  const [x, y, w, h] = cam;
  // « dessus » : la largeur de la carte autour de la caméra, qui dépasse de 6 px de chaque côté (overlays, .pochette).
  return rectAlerte(page, place === 'dessus' ? [x - 6, w + 12, y] : [x, Math.min(w, place.largeur), y + h]);
}
function rectCapture(cadres, scene) {
  if (scene.camera === 'colonne') return cadres['capture.cadree'];
  if (scene.camera === 'cote') return cadres['capture.cote'];
  return [0, 0, 1920, 1080];
}

// Vue verticale d'une scène principale ; la scène secondaire est « pile » si elle garde la caméra, « plein » sinon.
// Une scène peut nommer sa vue (« vue », écrans du live Roblox).
const vueVerticale = (sc) => sc.vue ?? (sc.id === 'secondaire' ? (sc.camera ? 'pile' : 'plein') : VERT.vues[sc.id]);

// Reflet flouté du jeu sous la capture, vue « pile » (demande du client, 2026-10-30 : « un blur de mon jeu en dessous,
// comme dans tous les streams, que ça habille ») : une scène qui ne contient que la capture, posée sous le jeu
// (vertical.reflet.cadre) et floutée par les filtres « Mise à l'échelle » d'OBS (aucun filtre de flou dans OBS, pas de module).
// Rien au-dessus de la capture : le flou qui déborde est caché par le jeu.
// Reflet invisible du 2026-10-30 au 2026-11-05 : l'appel à element() oubliait l'identifiant, la capture était écrite
// sans position ni cadre (NaN) et OBS la posait au centre. La scène a désormais la taille de la bande (custom_size). Flou par une chaîne de filtres « Mise à l'échelle » (vertical.reflet.etapes) :
// réduite par paliers en « area » puis réagrandie par paliers de 2 en bilinéaire. En un seul saut (72 px puis agrandie),
// le flou sortait en gros carrés (« pixelisé à mort », le client, 2026-11-05). Couleurs du jeu inchangées.
function sceneReflet(capture, nom, canevas) {
  const R = VERT.reflet;
  const [, , bw, bh] = R.cadre;
  const item = element(capture, 1, [0, 0, bw, bh], 'exterieur', { k: 1, canevas: [bw, bh] });
  const hk = { 'OBSBasic.SelectScene': [], 'libobs.show_scene_item.1': [], 'libobs.hide_scene_item.1': [] };
  const filtres = R.etapes.map(([l, h, sampling], i) => filtre(`Flou ${i + 1}`, 'scale_filter', 'scale_filter', { resolution: `${l}x${h}`, sampling, undistort: false }));
  return {
    ...source(`TikTok — ${nom}`, 'scene', { id_counter: 1, custom_size: true, cx: bw, cy: bh, items: [item], order: 0, canvas_active: true }, { mixers: 0, hotkeys: hk, filters: filtres }),
    canvas_uuid: canevas,
  };
}

// Scènes du canevas vertical, sans aucun son : un son présent dans une scène verticale active serait mixé dans le live
// Twitch / YouTube (le micro coupé des pauses reviendrait). TikTok LIVE Studio prend le micro et le son du PC lui-même.
function construireVertical(seance, com, canevas) {
  const cadres = VERT.cadres[seance.marque];
  const aligner = ALIGNEMENT[VERT.capture_alignee[seance.marque]] ?? 0;
  const entiere = VERT.capture_entiere?.seances?.includes(seance.id);
  const sources = [];
  const scenes = [];
  const parVue = new Map();
  const avecReflet = VERT.reflet?.seances?.includes(seance.id);
  const refletJeu = avecReflet ? sceneReflet(com.capture, VERT.reflet.nom, canevas) : null;
  const refletVr = avecReflet && seance.vr ? sceneReflet(com['ecran:vr'], `${VERT.reflet.nom} VR`, canevas) : null;
  for (const sc of seance.scenes) {
    const vue = vueVerticale(sc);
    if (!vue) throw new Error(`Pas de vue verticale pour la scène « ${sc.nom} » (${seance.nom}) : voir vertical.vues dans seances.json`);
    if (parVue.has(vue)) continue;
    const nom = `TikTok — ${sc.nom}`;
    parVue.set(vue, nom);
    // « pile-vr » : la même disposition que « pile », avec la vue du casque à la place de la capture du jeu.
    const enVr = vue === 'pile-vr';
    const disposition = enVr ? 'pile' : vue;
    const enPile = disposition === 'pile' || vue === 'fin-jeu'; // Fin en jeu : mêmes places, le générique à la place du bandeau
    const capture = enVr ? com['ecran:vr'] : com.capture;
    const reflet = enVr ? refletVr : refletJeu;
    const ov = overlayVertical(seance, disposition, sc.nom);
    sources.push(ov);
    const items = [];
    let n = 0;
    const ajouter = (src, rect, aj, opt) => items.push(element(src, ++n, rect, aj, { k: 1, canevas: [VW, VH], ...opt }));
    const plein = [0, 0, VW, VH];
    if (vue === 'discussion') { ajouter(com.camera, cadres['camera.discussion'], 'exterieur'); ajouter(ov, plein, 'etirer'); }
    else {
      ajouter(ov, plein, 'etirer');
      if (enPile) {
        // Le reflet est agrandi en bicubique (sans filtre, le flou garde des marches d'escalier).
        if (reflet) items.push({ ...element(reflet, ++n, VERT.reflet.cadre, 'etirer', { k: 1, canevas: [VW, VH] }), scale_filter: 'bicubic' });
        ajouter(com.camera, cadres['camera.pile'], 'exterieur');
        // Écran entier (montage, dev) : la fenêtre sur toute la largeur, sans rien rogner ; le jeu remplit son cadre.
        const [cx, cy, cw, ch] = cadres['capture.pile'];
        if (entiere) ajouter(capture, [cx, cy, cw, VERT.capture_entiere.hauteur], 'interieur');
        else ajouter(capture, [cx, cy, cw, ch], 'exterieur', { aligner });
      }
      if (vue === 'plein') ajouter(com.capture, cadres['capture.plein'], 'interieur');
      if (vue === 'fin') ajouter(com.camera, cadres['camera.fin'], 'exterieur');
      // Plusieurs écrans et la caméra (Création de jeu : Studio en haut, caméra au milieu, BRYX Forge en bas).
      if (sc.ecrans) {
        for (const id of sc.ecrans) ajouter(com[`ecran:${id}`], cadres[`${sc.id}.${id}`], 'interieur');
        ajouter(com.camera, cadres[`camera.${sc.camera}`], 'exterieur');
      }
    }
    ajouter(com.alertesTikTok, placeAlerte('vertical', cadres, `camera.${disposition === 'fin-jeu' ? 'pile' : disposition}`, VERT.alertes[vue]), 'etirer');
    const hk = { 'OBSBasic.SelectScene': [] };
    for (const it of items) { hk[`libobs.show_scene_item.${it.id}`] = []; hk[`libobs.hide_scene_item.${it.id}`] = []; }
    // Synchro voix / image sur TikTok : le son passe par Audio Monitor et le câble, l'image arrive directement par la
    // caméra virtuelle ; on retarde l'image d'autant (vertical.retard_image_ms, mesuré au clap). 0 = pas de filtre.
    const retard = VERT.retard_image_ms > 0 ? [filtre('Synchro avec le son', 'gpu_delay', 'gpu_delay', { delay_ms: VERT.retard_image_ms })] : [];
    scenes.push({ ...source(nom, 'scene', { id_counter: n, custom_size: false, items, order: scenes.length, canvas_active: true }, { mixers: 0, hotkeys: hk, filters: retard }), canvas_uuid: canevas });
  }
  for (const r of [refletJeu, refletVr]) if (r) scenes.push({ ...r, settings: { ...r.settings, order: scenes.length } }); // listées après les vues
  return { sources, scenes, lien: (sc) => [{ width: VW, height: VH, scene: parVue.get(vueVerticale(sc)) }] };
}

function construire(seance, canevasVertical) {
  const cadres = conf.cadres[seance.marque];
  const com = sourcesCommunes(seance);
  const sources = Object.values(com);
  const musiques = new Map();
  const chats = new Map();
  const chatPour = (cle, rect) => {
    if (!chats.has(cle)) { const s = sourceChat(seance, cle, rect); chats.set(cle, s); sources.push(s); }
    return chats.get(cle);
  };
  const scenes = [];
  const vertical = construireVertical(seance, com, canevasVertical);
  for (const sc of seance.scenes) {
    const items = [];
    let n = 0;
    const ajouter = (src, rect, aj) => items.push(element(src, ++n, rect, aj));
    const ov = sc.overlay ? overlay(seance, sc) : null;
    if (ov) sources.push(ov);
    const pleinEcran = sc.capture && (!sc.camera || ['coin', 'vr', 'fin-jeu'].includes(sc.camera));
    const capture = com[`ecran:${sc.capture}`] ?? com.capture; // un écran précis (live Roblox, casque VR), sinon la capture de la séance
    // Ordre de bas en haut : capture plein écran puis habillage par-dessus ; sinon habillage en fond puis la capture cadrée.
    if (pleinEcran) { ajouter(capture, rectCapture(cadres, sc), 'interieur'); if (ov) ajouter(ov); }
    else { if (ov) ajouter(ov); if (sc.capture) ajouter(capture, rectCapture(cadres, sc), 'interieur'); }
    for (const id of sc.ecrans ?? []) ajouter(com[`ecran:${id}`], cadres[`${sc.id}.${id}`], 'interieur'); // plusieurs écrans à la fois (Création de jeu)
    if (sc.camera) ajouter(com.camera, cadres[`camera.${sc.camera}`], 'exterieur');
    if (sc.chat) { const [cle, rect] = cadreChat(cadres, sc); ajouter(chatPour(cle, rect), rect, 'etirer'); }
    // Son : le micro n'est présent que là où l'on parle (Pause, Pause bébé, Souci technique le coupent d'office).
    if (!sc.micro_coupe) ajouter(com.micro);
    // Discord là où l'on joue, répond ou dit au revoir (Fin : demande du client, 2026-11-07).
    // Pas dans une scène au micro coupé : on n'y entend que la musique (Démarrage, pauses, souci ; 2026-12-28).
    if (com.discord && !sc.micro_coupe && (sc.capture || sc.ecrans || ['discussion', 'fin'].includes(sc.id))) ajouter(com.discord);
    if (sc.capture === 'vr') ajouter(com.sonVr);
    if (sc.musique) {
      if (!musiques.has(sc.musique)) { const m = musique(sc.musique); musiques.set(sc.musique, m); sources.push(m); }
      ajouter(musiques.get(sc.musique));
    }
    const place = placeAlerte('large', cadres, `camera.${sc.camera}`, conf.alertes[sc.camera ?? (sc.capture ? 'jeu' : 'sans')]);
    ajouter(com.alertes, place, 'etirer');
    if (com.alertesYoutube) ajouter(com.alertesYoutube, place, 'etirer');
    const hk = { 'OBSBasic.SelectScene': [touche(sc.touche)] };
    for (const it of items) { hk[`libobs.show_scene_item.${it.id}`] = []; hk[`libobs.hide_scene_item.${it.id}`] = []; }
    scenes.push({ ...source(sc.nom, 'scene', { id_counter: n, custom_size: false, items, canvas: vertical.lien(sc) }, { mixers: 0, hotkeys: hk }), canvas_uuid: CANEVAS });
  }
  return {
    name: seance.nom,
    groups: [],
    // « Écran du moment » (live Roblox) et « Vue du casque » (gaming) sont listées en dernier : elles ne se montrent pas seules.
    scene_order: [...seance.scenes.map((s) => ({ name: s.nom })), ...(seance.ecrans ? [{ name: NOM_SCENE_ECRAN }] : []), ...(seance.vr ? [{ name: NOM_SCENE_CASQUE }] : [])],
    current_scene: seance.scenes[0].nom,
    current_program_scene: seance.scenes[0].nom,
    canvases: [{ info: { name: CANEVAS_VERTICAL, uuid: canevasVertical, private: false, flags: 14 } }],
    current_transition: TRANSITION, transition_duration: 300, transitions: [transition(seance)], quick_transitions: [],
    saved_projectors: [], preview_locked: false, scaling_enabled: false, scaling_level: 0, scaling_off_x: 0, scaling_off_y: 0,
    // Scripts OBS : le service des soutiens du live (obs/soutiens.lua → obs/soutiens.mjs) à l'ouverture ; pour le live
    // Roblox, celui qui fait suivre à « Écran du moment » la dernière scène d'écran montrée (obs/ecran.lua).
    modules: { 'scripts-tool': [
      { path: `${RACINE.replaceAll('\\', '/')}/obs/soutiens.lua`, settings: {} },
      ...(seance.ecrans ? [{ path: `${RACINE.replaceAll('\\', '/')}/obs/ecran.lua`, settings: {} }] : []),
      ...(seance.vr ? [{ path: `${RACINE.replaceAll('\\', '/')}/obs/vr.lua`, settings: {} }] : []),
    ] },
    resolution: { x: W, y: H }, version: ref.version ?? 2,
    sources: [...sources, ...vertical.sources, ...scenes, ...vertical.scenes],
  };
}

// ---------- Plateau : tournage des vidéos face caméra, montées ensuite (pas de live) ----------
// Demande du client, 2026-10-09 : « quand je fait du montage c'est la qualité maximale qui me faut ». Collection à part :
// la caméra y passe à la résolution de seances.json (plateau.camera) sans toucher aux lives (1080p, 60 i/s). L'image du
// montage est le fichier de la webcam (Source Record à la taille réelle de la caméra, qualité quasi sans perte) ;
// l'enregistrement d'OBS sert au son et aux plans d'écran. Ni habillage, ni chat, ni alertes, ni image TikTok.
function construirePlateau(plateau) {
  const [cw, ch] = plateau.camera.resolution.split('x').map(Number);
  const camera = cameraReference(
    { resolution: plateau.camera.resolution, last_resolution: plateau.camera.resolution, res_type: 1, frame_interval: Math.round(1e7 / plateau.camera.fps) },
    // encoder : H.264 nommé (2026-12-19) ; sans lui, le module prendrait l'encodeur d'enregistrement du profil, passé en HEVC.
    { scale: false, resolution: plateau.camera.resolution, width: cw, height: ch, rate_control: 'CQP', cqp: plateau.enregistrement_webcam.cqp,
      preset: plateau.enregistrement_webcam.preset, path: plateau.enregistrement_webcam.dossier, encoder: 'nvenc' },
  );
  // Micro en direct (TOURNAGE.md du Plateau, 2026-09-30) : seul un limiteur évite la saturation, le nettoyage se fait au
  // montage. Décalé pour que voix et lèvres coïncident dans les fichiers d'OBS (mesuré avec la caméra en 4K).
  const { reglages } = microReference();
  const micro = source('Micro', 'wasapi_input_capture', reglages, {
    sync: plateau.micro_decalage_ms * 1e6, mixers: piste(1) | piste(2), // pas de TikTok au Plateau
    filters: [filtre('Limiteur', 'limiter_filter', 'limiter_filter', { threshold: -3, release_time: 60 })],
  });
  // Pas le même nom que la scène « Écran » : OBS ne savait plus laquelle on lui demandait, et le bouton du Stream Deck
  // ne changeait pas de scène (2026-10-14).
  const ecran = source('Capture de l’écran', 'monitor_capture', refSource("Capture d'écran 2").settings, { mixers: 0, hotkeys: {} });
  // Le son de ce qu'on montre, sur la piste 3 de l'enregistrement (la voix reste seule sur la 2) : tout ce que joue le PC
  // pour l'écran entier, seulement le navigateur pour la page web (demande du client, 2026-10-14).
  const contenuSon = piste(1) | piste(3);
  const sonPc = source('Son du PC', 'wasapi_output_capture', { device_id: 'default' }, { mixers: contenuSon });
  // Vidéos d'explication (2026-10-14) : une fenêtre plutôt que tout l'écran, tantôt le navigateur, tantôt l'IDE. Reprises
  // des captures de l'ancienne collection (Arc, PhpStorm) ; titre exact, sinon n'importe quelle fenêtre du même programme
  // (priority 2). Capture Windows (method 2) : Chromium et Java y sont nets. Le choix fait dans OBS est gardé à la régénération.
  const fenetre = (nom, ref, son) => source(nom, 'window_capture', { ...refSource(ref).settings, method: 2, priority: 2, cursor: true, client_area: true, capture_audio: son },
    { mixers: son ? contenuSon : 0, hotkeys: {} });
  const web = fenetre('Page web', 'Capture WEB', true);
  const code = fenetre('Code', 'Phpstorm Full', false);
  const plein = [0, 0, MW, MH];
  const coin = plateau.cadres['camera.coin'];
  const contenu = {
    plateau: [[camera, plein, 'exterieur'], [micro]],
    ecran: [[ecran, plein, 'interieur'], [sonPc]],
    'web-camera': [[web, plein, 'interieur'], [camera, coin, 'exterieur'], [micro]],
    'code-camera': [[code, plein, 'interieur'], [camera, coin, 'exterieur'], [micro]],
  };
  const scenes = plateau.scenes.map((sc) => {
    const items = contenu[sc.id].map(([src, rect, aj], i) => element(src, i + 1, rect, aj));
    const hk = { 'OBSBasic.SelectScene': [] };
    for (const it of items) { hk[`libobs.show_scene_item.${it.id}`] = []; hk[`libobs.hide_scene_item.${it.id}`] = []; }
    return { ...source(sc.nom, 'scene', { id_counter: items.length, custom_size: false, items }, { mixers: 0, hotkeys: hk }), canvas_uuid: CANEVAS };
  });
  return {
    name: plateau.nom, groups: [],
    scene_order: plateau.scenes.map((s) => ({ name: s.nom })),
    current_scene: plateau.scenes[0].nom, current_program_scene: plateau.scenes[0].nom,
    current_transition: 'Coupure', transition_duration: 300, transitions: [], quick_transitions: [],
    saved_projectors: [], preview_locked: false, scaling_enabled: false, scaling_level: 0, scaling_off_x: 0, scaling_off_y: 0,
    modules: {}, resolution: { x: W, y: H }, version: ref.version ?? 2,
    sources: [camera, micro, ecran, sonPc, web, code, ...scenes],
  };
}

// OBS réécrit les places dans l'unité de sa toile, arrondies au demi-pixel : seules les places relatives se comparent, à deux
// pixels près. Sinon chaque fermeture d'OBS ferait croire que les alertes ont bougé (vu le 2026-12-28).
const ECART_PLACE = 2 / 540;
const memePlace = (a, b) => a.bounds_type === b.bounds_type && ['pos_rel', 'bounds_rel'].every((c) => ['x', 'y'].every((k) => Math.abs(a[c]?.[k] - b[c]?.[k]) <= ECART_PLACE));

// L'habillage d'une collection gardée : la transition, le style et la police du chat, et le micro retiré des scènes où il est
// coupé. Rien d'autre ne bouge ; une collection déjà à jour ne donne rien à faire.
const ALERTES_OBS = ['Alertes', 'Alertes YouTube', 'Alertes TikTok'];
const PLACE = ['pos', 'pos_rel', 'scale', 'scale_rel', 'scale_ref', 'bounds', 'bounds_rel', 'bounds_type', 'bounds_align', 'bounds_crop', 'align', 'rot', 'crop_left', 'crop_top', 'crop_right', 'crop_bottom', 'scale_filter'];
function rhabiller(actuelle, neuve, seance) {
  const faits = [];
  const reglages = {};
  const [voulue] = neuve.transitions;
  const la = (actuelle.transitions ?? []).find((t) => t.name === TRANSITION);
  if (voulue && la?.settings.path !== voulue.settings.path) {
    const vieilles = [TRANSITION, ...ANCIENNES_TRANSITIONS];
    reglages.transitions = [voulue, ...(actuelle.transitions ?? []).filter((t) => !vieilles.includes(t.name))];
    if (vieilles.includes(actuelle.current_transition)) reglages.current_transition = TRANSITION;
    faits.push(`transition « ${TRANSITION} »`);
  }
  for (const s of actuelle.sources.filter((x) => Object.values(NOMS_CHAT).includes(x.name))) {
    const n = neuve.sources.find((x) => x.name === s.name);
    if (!n || n.settings.css === s.settings.css) continue;
    s.settings.css = n.settings.css;
    s.settings.url = adresseChat(s.settings.url, seance.marque);
    faits.push(`style de « ${s.name} »`);
  }
  // Les alertes, posées sur la caméra de chaque scène (large et TikTok) : seule leur place change, le reste est à lui.
  const deplacees = new Set();
  for (const scene of actuelle.sources.filter((x) => x.id === 'scene')) {
    const items = neuve.sources.find((x) => x.id === 'scene' && x.name === scene.name)?.settings.items ?? [];
    for (const it of scene.settings.items.filter((x) => ALERTES_OBS.includes(x.name))) {
      const voulu = items.find((x) => x.name === it.name);
      if (!voulu || memePlace(it, voulu)) continue;
      for (const c of PLACE) if (c in voulu) it[c] = structuredClone(voulu[c]);
      deplacees.add(scene.name);
    }
  }
  if (deplacees.size) faits.push(`alertes reposées sur la caméra (${[...deplacees].join(', ')})`);
  for (const sc of (seance.scenes ?? []).filter((x) => x.micro_coupe)) {
    const scene = actuelle.sources.find((s) => s.id === 'scene' && s.name === sc.nom);
    const micro = scene?.settings.items.find((it) => it.name === 'Micro');
    if (!micro) continue;
    scene.settings.items = scene.settings.items.filter((it) => it !== micro);
    delete scene.hotkeys?.[`libobs.show_scene_item.${micro.id}`]; delete scene.hotkeys?.[`libobs.hide_scene_item.${micro.id}`];
    faits.push(`micro retiré de « ${sc.nom} »`);
  }
  return { faits, reglages };
}

// --ajouter : la collection du disque, plus les scènes, sources et scripts que le générateur y ajouterait. Une source est
// reconnue à son nom ; les nouvelles scènes pointent vers les sources déjà là (leurs identifiants remplacent les neufs).
function greffer(actuelle, neuve, seance) {
  const presentes = new Map(actuelle.sources.map((s) => [s.name, s]));
  const ajouts = neuve.sources.filter((s) => !presentes.has(s.name));
  const uuid = new Map(neuve.sources.map((s) => [s.uuid, presentes.get(s.name)?.uuid ?? s.uuid]));
  for (const s of ajouts) for (const it of s.settings.items ?? []) it.source_uuid = uuid.get(it.source_uuid);
  const canevas = new Map(actuelle.sources.filter((s) => s.canvas_uuid).map((s) => [s.canvas_uuid, true]));
  for (const s of ajouts) if (s.canvas_uuid && !canevas.has(s.canvas_uuid)) throw new Error(`Canevas inconnu pour « ${s.name} » : régénère la collection au lieu de la compléter`);
  const verticales = actuelle.sources.filter((s) => s.canvas_uuid && s.canvas_uuid !== CANEVAS).length;
  ajouts.filter((s) => s.canvas_uuid && s.canvas_uuid !== CANEVAS).forEach((s, i) => { s.settings.order = verticales + i; });
  // Chaque scène neuve se range après celle qui la précède dans le générateur.
  const ordre = actuelle.scene_order.map((s) => s.name);
  neuve.scene_order.forEach(({ name }, i) => {
    if (ordre.includes(name)) return;
    const avant = neuve.scene_order.slice(0, i).map((s) => s.name).findLast((n) => ordre.includes(n));
    ordre.splice(avant ? ordre.indexOf(avant) + 1 : 0, 0, name);
  });
  const habillage = rhabiller(actuelle, neuve, seance);
  // Fin en jeu : une capture que le client a ajoutée lui-même dans « Jeu » (une fenêtre, un second écran…) y est reprise.
  const finJeu = ajouts.find((s) => s.name === seance.scenes?.find((x) => x.id === 'fin-jeu')?.nom);
  if (finJeu) {
    const connues = new Set(neuve.sources.map((s) => s.name));
    const siennes = presentes.get(seance.scenes.find((x) => x.id === 'principal').nom).settings.items.filter((it) => !connues.has(it.name));
    for (const it of siennes) {
      const id = ++finJeu.settings.id_counter;
      finJeu.settings.items.splice(1, 0, { ...structuredClone(it), id });
      finJeu.hotkeys[`libobs.show_scene_item.${id}`] = []; finJeu.hotkeys[`libobs.hide_scene_item.${id}`] = [];
      habillage.faits.push(`« ${it.name} » reprise dans ${finJeu.name}`);
    }
  }
  const scripts = actuelle.modules?.['scripts-tool'] ?? [];
  const scriptsNeufs = (neuve.modules['scripts-tool'] ?? []).filter((s) => !scripts.some((a) => a.path === s.path));
  return { ajouts: [...ajouts.map((s) => s.name), ...habillage.faits], collection: { ...actuelle, ...habillage.reglages, scene_order: ordre.map((name) => ({ name })), sources: [...actuelle.sources, ...ajouts],
    modules: { ...actuelle.modules, 'scripts-tool': [...scripts, ...scriptsNeufs] } } };
}

const FICHIERS = { gaming: 'Live_Gaming.json', montage: 'Live_Montage.json', dev: 'Live_Dev.json', roblox: 'Live_Roblox.json', plateau: 'Plateau.json' };
// Collection ouverte : demandée à OBS quand il tourne (user.ini n'est réécrit qu'à la fermeture d'OBS : après un
// changement de collection, il désigne encore l'ancienne — constaté le 2026-10-07), sinon lue dans user.ini.
// OBS absent de la liste des processus : rien n'est ouvert, les trois collections peuvent s'écrire.
const ouverteDansObs = ECRIRE ? await collectionOuverte() : undefined;
const obsLance = (() => { try { return execFileSync('tasklist', ['/FI', 'IMAGENAME eq obs64.exe', '/NH'], { encoding: 'utf8', windowsHide: true }).includes('obs64.exe'); } catch { return true; } })();
const ouverte = (() => { try { return /SceneCollectionFile=(.+)/.exec(fs.readFileSync(path.join(process.env.APPDATA, 'obs-studio', 'user.ini'), 'utf8'))?.[1]?.trim(); } catch { return undefined; } })();
const estOuverte = (seance) => (ouverteDansObs ? ouverteDansObs === seance.nom : obsLance && ouverte === FICHIERS[seance.id]);
const horodatage = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
// Identifiant du canevas Aitum Vertical déjà créé par le module dans la collection : on le garde.
function canevasVerticalExistant(fichier) {
  try { return JSON.parse(fs.readFileSync(fichier, 'utf8')).canvases?.find((c) => c.info?.name === CANEVAS_VERTICAL)?.info?.uuid; } catch { return undefined; }
}
const collections = [
  ...conf.seances.map((seance) => ({ seance, fabriquer: (fichier) => construire(seance, canevasVerticalExistant(fichier) ?? crypto.randomUUID()) })),
  ...(conf.plateau ? [{ seance: { id: 'plateau', nom: conf.plateau.nom }, fabriquer: () => construirePlateau(conf.plateau) }] : []),
];
// --seulement <id>[,<id>…] : n'écrit que ces collections (les autres restent telles qu'OBS les a laissées).
const iSeulement = process.argv.indexOf('--seulement');
const AJOUTER = process.argv.includes('--ajouter');
const SEULEMENT = iSeulement > 0 ? process.argv[iSeulement + 1]?.split(',') : undefined;
if (SEULEMENT?.some((id) => !FICHIERS[id])) throw new Error(`--seulement : séance inconnue (${SEULEMENT.join(', ')})`);
for (const { seance, fabriquer } of collections) {
  if (SEULEMENT && !SEULEMENT.includes(seance.id)) continue;
  const fichier = path.join(SCENES_OBS, FICHIERS[seance.id]);
  let col = fabriquer(fichier);
  if (AJOUTER && fs.existsSync(fichier)) {
    const g = greffer(JSON.parse(fs.readFileSync(fichier, 'utf8')), col, seance);
    console.log(`${FICHIERS[seance.id]} : ${g.ajouts.length ? `à faire : ${g.ajouts.join(' | ')}` : 'rien à ajouter'}`);
    if (!g.ajouts.length) continue;
    col = g.collection;
  }
  const verticales = col.sources.filter((s) => s.canvas_uuid && s.canvas_uuid !== CANEVAS).map((s) => s.name);
  const resume = col.scene_order.map((s) => s.name).join(' | ') + (verticales.length ? ` ; vertical : ${verticales.join(' | ')}` : '');
  if (!ECRIRE) { console.log(`[simulation] ${FICHIERS[seance.id]} — ${seance.nom} : ${resume} (${col.sources.length} sources)`); continue; }
  if (estOuverte(seance)) { console.log(`IGNORÉ ${FICHIERS[seance.id]} : collection ouverte dans OBS, change de collection puis relance.`); continue; }
  if (fs.existsSync(fichier)) {
    // L'adresse des alertes StreamElements (avec sa clé) n'est posée que dans OBS : on la garde d'une génération à l'autre.
    // Vide dans cette collection (neuve : live Roblox, 2026-11-03) : reprise d'une autre collection de la même marque.
    // Avec --ajouter, ces sources sont celles du disque : la reprise ci-dessous ne change rien.
    const avant = JSON.parse(fs.readFileSync(fichier, 'utf8')).sources;
    const memeMarque = conf.seances.filter((s) => s.marque === seance.marque && s.id !== seance.id).map((s) => path.join(SCENES_OBS, FICHIERS[s.id]));
    const urlAilleurs = (nom) => {
      for (const f of memeMarque) { try { const u = JSON.parse(fs.readFileSync(f, 'utf8')).sources.find((s) => s.name === nom)?.settings?.url; if (u) return u; } catch { /* collection absente */ } }
      return undefined;
    };
    for (const nom of ['Alertes', 'Alertes YouTube']) {
      const ancienne = avant.find((s) => s.name === nom)?.settings?.url || urlAilleurs(nom);
      const neuve = col.sources.find((s) => s.name === nom);
      if (ancienne && neuve) neuve.settings.url = ancienne;
    }
    // La fenêtre choisie dans OBS pour une capture de fenêtre (navigateur, IDE, Premiere…) est gardée aussi : avant le
    // 2026-10-14, chaque régénération la remettait sur celle de la collection de référence.
    for (const neuve of col.sources.filter((s) => s.id === 'window_capture')) {
      const ancienne = avant.find((s) => s.name === neuve.name && s.id === 'window_capture')?.settings?.window;
      if (ancienne) neuve.settings.window = ancienne;
    }
    const archives = path.join(SCENES_OBS, '_archives_live');
    fs.mkdirSync(archives, { recursive: true });
    fs.copyFileSync(fichier, path.join(archives, `${horodatage}_${FICHIERS[seance.id]}`));
  }
  fs.writeFileSync(fichier + '.tmp', JSON.stringify(col, null, 4));
  JSON.parse(fs.readFileSync(fichier + '.tmp', 'utf8'));
  fs.renameSync(fichier + '.tmp', fichier);
  console.log(`écrit ${fichier} — ${resume}`);
}
