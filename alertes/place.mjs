// Où l'alerte est dessinée dans sa page, et où OBS la pose. Le widget StreamElements ne sait pas dans quelle scène il est :
// il dessine toujours l'alerte au même endroit de sa page (deux fois plus grande qu'à l'écran, pour rester nette), et
// chaque scène d'OBS place et réduit la page pour que l'alerte tombe sur la caméra du client.
// Lu par alertes/streamelements/habiller.mjs, alertes/tiktok/generer.mjs et obs/generer.mjs.

/** La bande de l'alerte dans sa page : largeur dessinée, agrandissement, et ligne du bas (ce qui est en dessous est vide). */
export const BANDE = { largeur: 396, echelle: 2, bas: 1000 };
export const PAGES = { large: [1920, 1080], vertical: [1080, 1920] };
/** Bord gauche de la bande : centrée dans la page. */
export const gauche = (page) => (PAGES[page][0] - BANDE.largeur * BANDE.echelle) / 2;

/** Rectangle à donner à la page entière pour que la bande occupe [x, largeur] et repose sur la ligne `bas`. */
export function rectAlerte(page, [x, largeur, bas]) {
  const s = largeur / (BANDE.largeur * BANDE.echelle);
  const [L, H] = PAGES[page];
  return [x - gauche(page) * s, bas - BANDE.bas * s, L * s, H * s].map((v) => Math.round(v * 1000) / 1000);
}
