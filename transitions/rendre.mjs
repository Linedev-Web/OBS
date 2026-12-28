// Refait les vidéos des transitions de scène des lives.
//
//   node transitions/rendre.mjs [latshow|linedev]        « Tuiles 3D » (index.html), une par marque
// « Le disque » (habillage vinyle, 2026-12-28) a son propre outil : rendre_disque.mjs. « Coup de moustache » a été retirée ce
// jour-là à la demande du client (transitions/_archives, hors git).
//
// Sans argument : les deux « Tuiles 3D », comme avant.
//
// OBS garde ouvert le fichier de la collection chargée : il ne peut pas être remplacé tant qu'elle est ouverte
// (EPERM). OBS fermé, ou sur une collection de l'autre marque choisie par le client. Ne pas changer de collection par
// obs-websocket : le 2026-10-16, OBS s'est figé en déchargeant Live — Gaming. Pour remplacer le fichier pendant que sa
// collection est ouverte, voir la ligne `transitions\` de CLAUDE.md (passer par un fichier provisoire).
//
// Sorties (VP9 avec transparence, son Opus, 60 i/s, 1,5 s), lues par la transition Stinger d'OBS (obs/generer.mjs) :
// - transition_latshow.webm et transition_linedev.webm (Tuiles 3D) ;
// - transition_<gaming|dev|roblox>_papa.webm : lues par les collections, un simple fondu depuis le 2026-12-28.
// Polices et bruitages : transitions/medias/ (copiés de overlays/commun/polices et de D:\Stream\Dev\Assets\Sons, licence
// Pixabay ; seules les polices sont versionnées).
// Après un nouveau rendu, OBS relit le fichier au prochain changement de collection (ou au redémarrage).
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const HYPERFRAMES = 'hyperframes@0.8.121'; // même version que le cockpit

const MARQUES = ['latshow', 'linedev'];
const tuiles = (marque) => ({ sortie: `transition_${marque}.webm`, options: [], variables: { marque } });

const demande = process.argv[2];
let rendus;
if (!demande) rendus = MARQUES.map(tuiles);
else if (MARQUES.includes(demande)) rendus = [tuiles(demande)];
else { console.error(`inconnu : ${demande} (latshow ou linedev)`); process.exit(1); }

let echecs = 0;
for (const { sortie, options, variables } of rendus) {
  console.log(`rendu ${sortie}…`);
  try {
    // shell: true pour trouver npx sous Windows ; d'où les guillemets échappés autour du JSON
    execFileSync('npx', ['--yes', HYPERFRAMES, 'render', '.', ...options, '--format', 'webm', '--fps', '60', '--quality', 'delivery',
      '--variables', `"${JSON.stringify(variables).replaceAll('"', '\\"')}"`, '-o', sortie, '--quiet'], { cwd: ICI, stdio: 'inherit', shell: true });
  } catch {
    echecs++;
    console.error(`ÉCHEC ${sortie} : si le message parle d'EPERM, OBS tient le fichier (voir l'en-tête de ce script).`);
  }
}
console.log(echecs ? `${echecs} rendu(s) en échec` : 'fini : changer de collection dans OBS pour qu’il relise les fichiers');
process.exit(echecs ? 1 : 0);
