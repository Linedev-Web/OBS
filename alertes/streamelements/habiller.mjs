// Écrit widget.html et widget.css des deux marques (latshow, linedev) : l'alerte « vinyle » (validée par le client le
// 2026-12-28). La pochette se pose, le disque en sort, l'autocollant dit le petit mot. Le moteur (widget.js) ne change pas.
// Les images (images/*.webp, tirées de overlays/vinyle/medias) sont écrites dans le CSS : un widget StreamElements ne voit
// pas les fichiers du PC. Les pages TikTok (alertes/tiktok/generer.mjs) reprennent ces deux fichiers.
//
//   node alertes/streamelements/habiller.mjs && node alertes/tiktok/generer.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const image = (nom) => `url(data:image/webp;base64,${fs.readFileSync(path.join(ICI, 'images', `${nom}.webp`)).toString('base64')})`;
const MARQUES = {
  latshow: { nom: 'Latshow', taille: 37, carton: '#17474A', papier: '#F3E9D7', clair: '#F0BE95', rond: '#D9583B', grand: '#D9A33B', rondGrand: '#1F5B5C' },
  linedev: { nom: 'linedev.fr', taille: 32, carton: '#3C4A2B', papier: '#F3E9D7', clair: '#E6D9A2', rond: '#D9583B', grand: '#D3C894', rondGrand: '#3C4A2B' },
};

const html = (m, c) => `<div class="scene" data-marque="${m}" aria-live="polite">
  <div class="alerte" id="alerte" hidden>
    <div class="lot">
      <div class="disque"><div class="tourne"><svg viewBox="0 0 200 200" aria-hidden="true">
        <defs><path id="arc" d="M26,100 A74,74 0 0 0 174,100"/></defs>
        <circle cx="100" cy="100" r="99" fill="var(--rond)"/><circle cx="100" cy="100" r="88" fill="none" stroke="var(--rond-texte)" stroke-width="1.2"/>
        <g fill="var(--rond-texte)" text-anchor="middle">
          <text x="100" y="68" font-family="Caprasimo" font-size="${c.taille}" letter-spacing="-.8">${c.nom}</text>
          <text x="52" y="105" font-family="Libre Franklin" font-weight="700" font-size="13">Face A</text><text x="148" y="105" font-family="Libre Franklin" font-weight="700" font-size="13">33 tours</text>
          <text font-family="Libre Franklin" font-weight="600" font-size="11.5"><textPath href="#arc" startOffset="50%">Enregistré en direct à la maison</textPath></text>
        </g><circle cx="100" cy="100" r="5" fill="#0b0a09"/></svg></div></div>
      <div class="plaque">
        <p class="titre" id="titre"></p>
        <div class="qui"><img class="vignette" id="avatar" alt="" hidden><p class="pseudo" id="pseudo"></p></div>
        <p class="detail" id="detail"></p>
        <p class="message" id="message"></p>
      </div>
      <p class="bulle" id="bulle"></p>
    </div>
  </div>
</div>
`;

const css = (m, c) => `@import url('https://fonts.googleapis.com/css2?family=Caprasimo&family=Libre+Franklin:wght@500;600;700;800&display=block');

/* Écrit par habiller.mjs : ne pas modifier à la main. Alertes ${m}, habillage « vinyle » (2026-12-28) : une pochette, son
   disque qui sort, l'autocollant. Ni néon, ni halo, ni particule, ni forme décorative à côté d'un texte. */
:root { --carton: ${c.carton}; --papier: ${c.papier}; --clair: ${c.clair}; --rond: ${c.rond}; --rond-texte: #1B1410; --bulle-texte: #1B1410; --haut: 40px; }
/* Les grands moments (cadeau, Super Chat, raid) : la pochette change de couleur. */
.theme-gift, .theme-superchat, .theme-raid { --carton: ${c.grand}; --papier: #1B1510; --clair: #8A2A12; --rond: ${c.rondGrand}; --rond-texte: #F3E9D7; --bulle-texte: #F3E9D7; }

* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: 1920px; height: 1080px; overflow: hidden; background: transparent; }
.scene { position: absolute; inset: 0; }

/* Centrée sur la page. Dans OBS, la source « Alertes » (1920×1080) est étirée sur tout le canevas. */
.alerte { position: absolute; left: 0; right: 0; top: calc(var(--haut) + 24px); display: flex; justify-content: center; }
.alerte[hidden] { display: none; }
.lot { position: relative; margin-right: 170px; scale: var(--echelle, 1); transform-origin: 50% 0; }

.plaque { position: relative; min-width: 600px; max-width: 1100px; min-height: 392px; padding: 62px 52px 40px; display: flex; flex-direction: column; justify-content: center;
  border-radius: 3px; color: var(--papier); background: ${image('carton')} center / 480px, var(--carton); background-blend-mode: overlay, normal; box-shadow: 0 14px 40px rgba(0, 0, 0, .45); }
.titre { font: 400 84px/1 'Caprasimo', serif; letter-spacing: -.02em; white-space: nowrap; }
.l { display: inline-block; white-space: pre; }
.qui { display: flex; align-items: center; gap: 20px; margin-top: 20px; }
.vignette { flex: none; width: 84px; height: 84px; border-radius: 50%; object-fit: cover; }
.vignette[hidden] { display: none; }
.pseudo { font: 400 58px/1.1 'Caprasimo', serif; letter-spacing: -.01em; color: var(--clair); white-space: nowrap; }
.detail { font: 600 32px/1.3 'Libre Franklin', sans-serif; margin-top: 8px; }
.message { display: none; font: 500 26px/1.4 'Libre Franklin', sans-serif; margin-top: 14px; max-width: 760px; }
.avec-message .message { display: block; }

.disque { position: absolute; right: -176px; top: 50%; width: 380px; height: 380px; margin-top: -190px; border-radius: 50%; background: ${image('disque')} center / 100% 100%; box-shadow: 0 0 8px rgba(0, 0, 0, .55); }
.tourne { position: absolute; inset: 0; border-radius: 50%; background: ${image('sillons')} center / 100% 100%; animation: tour 1.8s linear infinite; }
.disque svg { position: absolute; left: 33%; top: 33%; width: 34%; height: 34%; display: block; }

/* L'autocollant, au coin de la pochette. */
.bulle { position: absolute; left: -46px; top: -34px; z-index: 3; max-width: 340px; text-wrap: balance; padding: 16px 24px; rotate: -5deg; background: var(--rond); color: var(--bulle-texte);
  font: 800 25px/1.2 'Libre Franklin', sans-serif; box-shadow: 0 5px 14px rgba(0, 0, 0, .35); }

/* ---------- Mouvement ---------- 0 s la pochette · 0,35 s le son (widget.js) · 0,45 s le disque · 1,2 s l'autocollant. */
.entree .plaque { animation: pose .7s cubic-bezier(.2, .9, .2, 1) both; }
.entree .disque { animation: sortie-disque 1.1s .45s cubic-bezier(.25, .8, .2, 1) both; }
.entree .bulle { animation: colle .3s 1.2s cubic-bezier(.3, 1.5, .5, 1) both; }
.sortie { animation: range .42s ease-in forwards; }
@keyframes tour { to { transform: rotate(360deg); } }
@keyframes pose { from { opacity: 0; transform: translateY(70px); } to { opacity: 1; transform: none; } }
@keyframes sortie-disque { from { opacity: 0; transform: translateX(-190px); } 20% { opacity: 1; } to { opacity: 1; transform: none; } }
@keyframes colle { from { opacity: 0; transform: scale(1.5); } to { opacity: 1; transform: none; } }
@keyframes range { to { opacity: 0; transform: translateY(-24px); } }
`;

for (const [m, c] of Object.entries(MARQUES)) {
  fs.writeFileSync(path.join(ICI, m, 'widget.html'), html(m, c));
  fs.writeFileSync(path.join(ICI, m, 'widget.css'), css(m, c));
  console.log(`écrit ${m}/widget.html et ${m}/widget.css (${Math.round(css(m, c).length / 1024)} Ko)`);
}
