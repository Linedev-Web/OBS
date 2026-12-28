// Écrit widget.html et widget.css des deux marques (latshow, linedev), et dans widget.js l'énergie des morceaux : l'alerte
// « Sur ma caméra », choisie par le client et ses amis le 2026-12-28 (la pochette et son disque, en ligne le matin même,
// étaient trop gros). Une bande de papier posée sur la caméra, le nom et ce qui se passe, un bord qui suit la musique.
// Le grain du papier (images/carton.webp) est écrit dans le CSS : un widget StreamElements ne voit pas les fichiers du PC.
// Les pages TikTok (alertes/tiktok/generer.mjs) reprennent ces fichiers.
//
//   node alertes/streamelements/habiller.mjs && node alertes/tiktok/generer.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { BANDE, gauche } from '../place.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const lire = (...c) => fs.readFileSync(path.join(ICI, ...c), 'utf8');
const GRAIN = `url(data:image/webp;base64,${fs.readFileSync(path.join(ICI, 'images', 'carton.webp')).toString('base64')})`;
// Le papier de devant (la seconde encre de la marque) et celui de derrière.
const MARQUES = { latshow: { avant: '#D9A33B', arriere: '#D9583B' }, linedev: { avant: '#D3C894', arriere: '#D9583B' } };

const html = (m) => `<div class="scene" data-marque="${m}" aria-live="polite">
  <div class="alerte" id="alerte" hidden>
    <div class="feuille"><div class="papier arriere" id="arriere"></div></div>
    <div class="feuille"><div class="papier" id="avant"></div></div>
    <div class="mots" id="mots">
      <p class="qui"><span class="nom" id="pseudo"></span><span class="fait" id="detail"></span></p>
      <p class="message" id="message" hidden></p>
    </div>
  </div>
</div>
`;

const css = (m, c) => `@import url('https://fonts.googleapis.com/css2?family=Caprasimo&family=Libre+Franklin:wght@500;600&display=block');

/* Écrit par habiller.mjs : ne pas modifier à la main. Alertes ${m}, « Sur ma caméra » (2026-12-28). */
:root { --x: ${gauche('large')}px; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: 1920px; height: 1080px; overflow: hidden; background: transparent; }
.scene { position: absolute; inset: 0; }

/* Toujours au même endroit de la page, deux fois plus grande qu'à l'écran ; OBS pose la page pour que le bas de la bande
   tombe sur la caméra de la scène (alertes/place.mjs). La forme des papiers est dessinée par widget.js. */
.alerte { position: absolute; left: var(--x); top: ${BANDE.bas - 400}px; width: ${BANDE.largeur}px; height: 400px; transform: scale(${BANDE.echelle}); transform-origin: 0 100%; color: #1B1510; }
.alerte[hidden] { display: none; }
/* Une ombre courte : la bande se détache aussi de la bande du chat, qui a sa couleur. */
.feuille { position: absolute; inset: 0; filter: drop-shadow(0 0 2.5px rgba(20, 12, 4, .5)); }
.papier { position: absolute; inset: 0; background: ${GRAIN} center / 480px, ${c.avant}; background-blend-mode: overlay, normal; }
.papier.arriere { background-color: ${c.arriere}; }
.mots { position: absolute; left: 18px; right: 14px; bottom: 0; }
.qui { display: flex; flex-wrap: wrap; align-items: center; align-content: center; gap: 2px 9px; min-height: 56px; padding: 8px 0; }
.nom { font: 400 29px/1.1 'Caprasimo', serif; white-space: nowrap; }
.fait { font: 600 22px/1.1 'Libre Franklin', sans-serif; padding-top: 2px; overflow-wrap: anywhere; }
.message { font: 500 21px/1.25 'Libre Franklin', sans-serif; margin: -6px 0 13px; max-height: 79px; overflow: hidden; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
.message[hidden] { display: none; }
`;

const bac = { window: {} };
vm.runInNewContext(lire('..', 'onde', 'enveloppes.js'), bac);
const TABLE = JSON.parse(lire('..', 'sons', 'sons-alertes.json')).streamelements;
for (const [marque, sons] of Object.entries(TABLE)) for (const [cle, son] of Object.entries(sons)) if (son && !bac.window.ENVELOPPES[son]) throw new Error(`pas d'énergie pour le son « ${son} » (${marque}, ${cle}) : relancer alertes/onde/enveloppes.py`);
const ondes = `/* <ondes> */\nconst ONDES = ${JSON.stringify({ ...TABLE, sons: bac.window.ENVELOPPES })};\n/* </ondes> */`;
const moteur = lire('latshow', 'widget.js');
if (!/\/\* <ondes> \*\/[^]*\/\* <\/ondes> \*\//.test(moteur)) throw new Error('repères <ondes> introuvables dans latshow/widget.js');
const js = moteur.replace(/\/\* <ondes> \*\/[^]*\/\* <\/ondes> \*\//, () => ondes);

for (const [m, c] of Object.entries(MARQUES)) {
  for (const [nom, texte] of [['widget.html', html(m)], ['widget.css', css(m, c)], ['widget.js', js]]) {
    fs.writeFileSync(path.join(ICI, m, nom), texte);
    console.log(`écrit ${m}/${nom} (${Math.round(texte.length / 1024)} Ko)`);
  }
}
