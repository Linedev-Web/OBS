/* Habillage « vinyle » (2026-12-28), en plus de commun/scene.js et commun/papa.js (textes, conseil, cafés, statut) :
   - <div class="disque" data-face="Face A"> : pose les sillons et le rond central (dessin ci-dessous) ;
   - <div class="boucle" data-boucle="pause"> : la vidéo medias/pause.webm, lue seulement si elle est à l'écran ;
   - data-saute sur une boucle : le disque rayé, la même seconde qui revient (écran « souci technique »). */
(function () {
  // Les pages sont dans latshow/ et linedev/ ; les médias restent à côté de ce script.
  const MEDIAS = new URL('medias/', document.currentScript.src).href;
  const marque = () => (document.documentElement.dataset.seance === 'dev' ? 'linedev.fr' : 'Latshow');
  const rond = (face) => `<svg viewBox="0 0 200 200" aria-hidden="true"><defs><path id="arc" d="M26,100 A74,74 0 0 0 174,100"/></defs>
    <circle cx="100" cy="100" r="99" fill="var(--rond)"/><circle cx="100" cy="100" r="88" fill="none" stroke="var(--rond-texte)" stroke-width="1.2"/>
    <g fill="var(--rond-texte)" text-anchor="middle"><text x="100" y="68" font-family="Caprasimo" font-size="${marque() === 'Latshow' ? 37 : 32}" letter-spacing="-.8">${marque()}</text>
    <text x="52" y="105" font-family="Franklin" font-weight="700" font-size="13">${face}</text><text x="148" y="105" font-family="Franklin" font-weight="700" font-size="13">33 tours</text>
    <text font-family="Franklin" font-weight="600" font-size="11.5"><textPath href="#arc" startOffset="50%">Enregistré en direct à la maison</textPath></text></g>
    <circle cx="100" cy="100" r="13" fill="none" stroke="var(--rond-texte)" stroke-width=".8" opacity=".5"/><circle cx="100" cy="100" r="5" fill="#0b0a09"/></svg>`;
  function poserDisques() {
    document.querySelectorAll('.disque:not([data-pose])').forEach((d) => {
      d.dataset.pose = '';
      const t = document.createElement('div');
      t.className = 'tourne';
      t.innerHTML = rond(d.dataset.face || 'Face A');
      d.append(t);
    });
  }
  function poserBoucles() {
    document.querySelectorAll('[data-boucle]').forEach((el) => {
      if (el.querySelector('video') || !el.getClientRects().length) return;
      const v = document.createElement('video');
      Object.assign(v, { src: `${MEDIAS}${el.dataset.boucle}.webm`, muted: true, loop: true, autoplay: true, playsInline: true });
      if (el.dataset.place) v.style.cssText = el.dataset.place;
      el.append(v);
      v.play().catch(() => {});
      if (el.hasAttribute('data-saute')) {
        let debut = 1.2;
        let tours = 0;
        setInterval(() => { tours += 1; if (tours % 5 === 0) debut = 1 + Math.random() * 5; v.currentTime = debut; }, 1300);
      }
    });
  }
  document.addEventListener('DOMContentLoaded', poserDisques);
  document.addEventListener('live', () => setTimeout(poserBoucles, 0));
  window.addEventListener('load', () => setTimeout(poserBoucles, 300));
})();
