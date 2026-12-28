"""La musique des écrans d'attente depuis l'habillage « vinyle » (2026-12-28, le client : « pour les musiques de fond, c'est du
lofi déjà dispo dans Montage ») : ses 43 lofi sans paroles, avec un léger craquement de disque dessous.

    python musique/lofi.py            fabrique tout dans musique/_lofi/ (hors git)
    python musique/lofi.py --poser    met les morceaux à la place des anciens (OBS fermé), gardés dans _Archives_travail/

Source : Montage/04_Assets/Musique/Fond_Longues (Bibliothèque audio YouTube, licence standard ; crédits dans CREDITS.md à
côté). Niveau -18 LUFS, celui que règle OBS (VOLUME_MUSIQUE dans obs/generer.mjs). Répartition d'après l'humeur du catalogue
et le calme mesuré (attaques par seconde) : les plus doux pour la pause bébé, les plus vivants pour le démarrage. Écarté :
57 Cool Revenge, le plus nerveux.
"""
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

ICI = pathlib.Path(__file__).parent
FOND = pathlib.Path('D:/Stream/Montage/04_Assets/Musique/Fond_Longues')
NEUF = ICI / '_lofi'
FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')
LUFS = -18
CRAQUEMENT = -16                 # dB sous la musique
CHOIX = {
    'latshow/demarrage': [53, 47, 54, 61, 55, 58], 'latshow/pause': [48, 49, 73, 63, 56, 70],
    'latshow/bebe': [68, 85, 84, 83], 'latshow/fin': [64, 78, 80, 75],
    'linedev/demarrage': [46, 45, 50], 'linedev/pause': [72, 76, 82, 77], 'linedev/bebe': [81, 67], 'linedev/fin': [51, 43],
    'roblox/demarrage': [52, 60, 74], 'roblox/pause': [71, 69, 44, 65], 'roblox/bebe': [62, 66], 'roblox/fin': [79, 59],
}


def niveau(entree, filtre='anull'):
    r = subprocess.run([FFMPEG, '-hide_banner', '-nostats', *entree, '-filter_complex', f'{filtre},ebur128', '-f', 'null', '-'], capture_output=True, text=True, encoding='utf-8', errors='replace')
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', r.stderr)[-1])


def fabriquer(tache):
    dossier, m, craq = tache
    source = FOND / m['fichier']
    debut, fin = max(0, m['entend'][0] - .3), min(m['duree_s'], m['entend'][1] + 1.5)
    duree = fin - debut
    coupe = ['-ss', f'{debut:.2f}', '-t', f'{duree:.2f}', '-i', str(source)]
    gain = LUFS - niveau(coupe)
    sortie = NEUF / dossier / re.sub(r'_lofi_', '_', m['fichier'])
    sortie.parent.mkdir(parents=True, exist_ok=True)
    # La musique entre et sort en fondu ; le craquement, lui, continue d'un morceau à l'autre.
    filtre = (f'[0:a]aresample=48000,volume={gain:.2f}dB,afade=t=in:d=1.2,afade=t=out:st={duree - 3:.2f}:d=3[m];'
              f'[1:a]volume={LUFS + CRAQUEMENT - craq:.2f}dB[c];[m][c]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.89:level=0[o]')
    subprocess.run([FFMPEG, '-v', 'error', '-y', *coupe, '-stream_loop', '-1', '-i', str(ICI / 'vinyle' / 'craquement.wav'), '-filter_complex', filtre,
                    '-map', '[o]', '-map_metadata', '-1', '-metadata', f"title={m['titre']}", '-metadata', f"artist={m['artiste']}", '-c:a', 'libmp3lame', '-b:a', '192k', str(sortie)], check=True)
    return dossier, sortie.name, round(niveau(['-i', str(sortie)]), 1), round(duree)


def main():
    if '--poser' in sys.argv:
        if 'obs64.exe' in subprocess.run(['tasklist'], capture_output=True, text=True, errors='replace').stdout:
            sys.exit('OBS est ouvert : il tient les morceaux. Rien n’est changé.')
        archives = ICI / '_Archives_travail' / 'anciens_2026-12-28'
        for dossier in CHOIX:
            neufs = sorted((NEUF / dossier).glob('*.mp3'))
            if len(neufs) != len(CHOIX[dossier]):
                sys.exit(f'{dossier} : {len(neufs)} morceaux sur {len(CHOIX[dossier])}. Relance sans --poser.')
        for dossier in CHOIX:
            for f in sorted((ICI / dossier).glob('*.mp3')):
                (archives / dossier).mkdir(parents=True, exist_ok=True)
                shutil.move(str(f), str(archives / dossier / f.name))
            for f in sorted((NEUF / dossier).glob('*.mp3')):
                shutil.move(str(f), str(ICI / dossier / f.name))
            print(dossier, len(list((ICI / dossier).glob('*.mp3'))), 'morceaux')
        shutil.rmtree(NEUF)
        return
    morceaux = {m['numero']: m for m in json.loads((FOND / '_catalogue.json').read_text(encoding='utf-8'))['morceaux'] if m.get('ambiance') == 'lofi'}
    craq = niveau(['-i', str(ICI / 'vinyle' / 'craquement.wav')])
    with ThreadPoolExecutor(4) as ex:
        faits = list(ex.map(fabriquer, [(d, morceaux[n], craq) for d, ns in CHOIX.items() for n in ns]))
    for f in faits:
        print(*f, sep=' | ')
    print(len(faits), 'morceaux ; niveaux de', min(f[2] for f in faits), 'à', max(f[2] for f in faits), 'LUFS')


main()
