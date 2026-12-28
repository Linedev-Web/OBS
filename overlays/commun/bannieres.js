/* Bannières des projets du client (2026-12-28) : une carte crème, comme le cadre de la caméra, qui glisse depuis le bord
   droit de temps en temps. Textes et rythme : ../bannieres.js. La page donne la place : <div data-bannieres style="…">.
   - Le rythme tient d'une scène à l'autre : la page s'arrête quand sa scène est cachée (shutdown), l'heure de la dernière
     bannière est donc gardée dans le stockage local. Un live après plus de 3 h sans bannière repart de zéro.
   - Jamais dans les 20 premières secondes d'une scène.
   Essais : ?banniere=<id> l'affiche et la garde ; ?rythme=essai les lance même éteintes, minutes comptées en secondes
   et 3 s à l'écran. */
(function () {
  const params = new URLSearchParams(location.search);
  const FORCEE = params.get('banniere');
  const ESSAI = params.get('rythme') === 'essai';
  const MINUTE = ESSAI ? 1000 : 60000;
  const OUBLI = 180 * MINUTE;
  const CALME = FORCEE ? 0 : MINUTE / 3;
  const CLE = ESSAI ? 'bannieres-essai' : 'bannieres';
  const ouverture = Date.now();
  let conf = null;
  let affichee = false;
  let memoire = null; // sert seul si le stockage local est refusé

  const lire = () => { try { return JSON.parse(localStorage.getItem(CLE)) ?? memoire; } catch { return memoire; } };
  const garder = (m) => { memoire = m; try { localStorage.setItem(CLE, JSON.stringify(m)); } catch { /* memoire suffit */ } };

  function carte(b) {
    const c = document.createElement('div');
    c.className = 'banniere';
    const image = document.createElement('img');
    image.src = '../bannieres/' + b.image;
    image.alt = '';
    const textes = document.createElement('div');
    for (const cle of ['mot', 'nom', 'adresse']) {
      const t = document.createElement('p');
      t.className = 'banniere-' + cle;
      t.textContent = b[cle] || '';
      textes.append(t);
    }
    c.append(image, textes);
    return { c, image };
  }

  async function montrer(b, duree) {
    const place = document.querySelector('[data-bannieres]');
    if (!place || affichee) return;
    affichee = true;
    const { c, image } = carte(b);
    place.replaceChildren(c);
    try { await image.decode(); } catch { image.remove(); } // image absente : le texte suffit
    c.getBoundingClientRect(); // point de départ du glissement
    c.classList.add('vue');
    if (!duree) return;
    setTimeout(() => {
      c.classList.remove('vue');
      setTimeout(() => { c.remove(); affichee = false; }, 900);
    }, duree);
  }

  function battre() {
    const liste = conf?.liste ?? [];
    if (FORCEE) { const b = liste.find((x) => x.id === FORCEE); if (b) montrer(b, 0); return; }
    if (!(conf?.actif || ESSAI) || !liste.length || affichee) return;
    const maintenant = Date.now();
    const attente = conf.toutes_les_min * MINUTE;
    let m = lire();
    if (!m || maintenant - m.derniere > Math.max(OUBLI, 2 * attente) || m.derniere > maintenant) {
      m = { derniere: maintenant - attente + conf.premiere_min * MINUTE, rang: m?.rang ?? 0 };
      garder(m);
    }
    if (maintenant - m.derniere < attente || maintenant - ouverture < CALME) return;
    garder({ derniere: maintenant, rang: m.rang + 1 });
    montrer(liste[m.rang % liste.length], (ESSAI ? 3 : conf.duree_s) * 1000);
  }

  function relire() {
    const s = document.createElement('script');
    s.src = '../bannieres.js?t=' + Date.now();
    s.onload = () => { conf = window.BANNIERES; s.remove(); battre(); };
    s.onerror = () => s.remove();
    document.head.appendChild(s);
  }

  document.addEventListener('DOMContentLoaded', () => { relire(); setInterval(relire, 30000); setInterval(battre, 1000); });
})();
