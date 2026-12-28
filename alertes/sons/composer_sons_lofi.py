"""Les sons d'alerte de l'habillage « vinyle » (2026-12-28, le client : « des musiques d'alerte cool, genre lofi, en mode
chill »). Chaque alerte est un petit bout d'un de ses lofi : le diamant se pose, une ou deux mesures jouent, le son s'éteint.

    D:\\Stream\\Clone\\.venv\\Scripts\\python.exe alertes\\sons\\composer_sons_lofi.py [nom …]

La coupe se fait sur un premier temps (battue et grosse caisse mesurées par librosa), là où le morceau démarre vraiment :
la mesure dont l'énergie monte le plus par rapport à la précédente. Graves allégés (2026-10-16 : « ça casse les
oreilles »), -16 LUFS. Morceaux et droits : musique/lofi.py. Sortie : alertes/sons/lofi/ (hors git), réglages dans
catalogue.json à côté.
"""
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

import librosa
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfiltfilt

ICI = pathlib.Path(__file__).parent
FOND = pathlib.Path('D:/Stream/Montage/04_Assets/Musique/Fond_Longues')
DIAMANT = ICI.parent.parent / 'transitions' / 'medias' / 'craquement-transition.wav'
SORTIE = ICI / 'lofi'
FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')
FE = 48000
POSE = .30          # la musique part quand le diamant est posé
# nom : (numéro du lofi, temps joués). Petit geste, une mesure ; grand moment, deux.
SONS = {
    'follow': (53, 4), 'yt-abonne': (54, 4), 'abonnement': (47, 6), 'resub': (58, 6), 'gift': (46, 8), 'yt-membre': (61, 6),
    'don': (49, 6), 'superchat': (60, 8), 'bits': (52, 4), 'raid': (73, 8),
    'linedev-abonne': (55, 4), 'linedev-membre': (72, 6), 'linedev-tip': (56, 6), 'linedev-superchat': (50, 8),
}


def coupe(y):
    """Premier temps où le morceau démarre vraiment, et durée d'un temps (ramenée entre 70 et 100 à la minute)."""
    m = librosa.to_mono(y.T)
    env = librosa.onset.onset_strength(y=m, sr=FE, hop_length=512)
    _, temps = librosa.beat.beat_track(onset_envelope=env, sr=FE, hop_length=512, start_bpm=85, units='time')
    pas = float(np.median(np.diff(temps)))
    if pas < .5:                                   # battue deux fois trop vite
        temps, pas = temps[::2], pas * 2
    grave = np.abs(sosfiltfilt(butter(4, [35, 130], 'bandpass', fs=FE, output='sos'), m))
    force = lambda t, d: float(np.sqrt((m[int(t * FE):int((t + d) * FE)] ** 2).mean() + 1e-12))
    coup = lambda t: float(grave[int(max(0, t - .03) * FE):int((t + .09) * FE)].mean())
    phase = max(range(4), key=lambda p: np.mean([coup(t) for t in temps[p::4]]))
    mesures = [t for t in temps[phase::4] if 2 * pas < t < len(m) / FE - 10 * pas]
    note = lambda t: 20 * np.log10(force(t, 4 * pas) / force(t - 2 * pas, 2 * pas)) + 8 * np.log10(force(t, 4 * pas)) + 3 * np.log10(coup(t) + 1e-9)
    t = max(mesures, key=note)
    autour = env[int((t - .06) * FE / 512):int((t + .08) * FE / 512) + 1]       # l'attaque exacte, pas la grille
    return (int((t - .06) * FE / 512) + int(np.argmax(autour))) * 512 / FE - .025, pas


def fabriquer(nom):
    numero, n = SONS[nom]
    source = next(FOND.glob(f'{numero}_lofi_*.mp3'))
    with tempfile.TemporaryDirectory() as d:
        wav = pathlib.Path(d) / 'a.wav'
        subprocess.run([FFMPEG, '-v', 'error', '-y', '-i', str(source), '-ar', str(FE), '-ac', '2', str(wav)], check=True)
        y, _ = sf.read(wav)
        t, pas = coupe(y)
        duree = min(max(n * pas, 2.6), 5.6) + .9                 # la dernière note a le temps de s'éteindre
        x = y[int(t * FE):int((t + duree) * FE)].copy()
        x = sosfiltfilt(butter(2, 75, 'highpass', fs=FE, output='sos'), x, axis=0)
        x -= .5 * sosfiltfilt(butter(1, 150, 'lowpass', fs=FE, output='sos'), x, axis=0)
        s = np.arange(len(x)) / FE
        x *= (np.clip(s / .02, 0, 1) * np.clip((s[-1] - s) / 1.4, 0, 1) ** 1.6)[:, None]
        x *= .11 / np.sqrt((x[:int(2 * FE)] ** 2).mean())
        diamant, _ = sf.read(DIAMANT)
        total = np.zeros((int((POSE + duree) * FE), 2))
        total[:len(diamant)] += diamant[:len(total)] * 1.1
        total[int(POSE * FE):int(POSE * FE) + len(x)] += x[:len(total) - int(POSE * FE)]
        sf.write(wav, total, FE)
        lit = subprocess.run([FFMPEG, '-hide_banner', '-nostats', '-i', str(wav), '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True, encoding='utf-8', errors='replace').stderr
        lufs = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', lit)[-1])
        SORTIE.mkdir(exist_ok=True)
        subprocess.run([FFMPEG, '-v', 'error', '-y', '-i', str(wav), '-af', f'volume={-16 - lufs:.2f}dB,alimiter=limit=0.84:level=0', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '160k', str(SORTIE / f'{nom}.mp3')], check=True)
    return nom, {'morceau': source.stem, 'debut_s': round(t, 2), 'tempo': round(60 / pas), 'duree_s': round(POSE + duree, 2)}


if __name__ == '__main__':
    noms = sys.argv[1:] or list(SONS)
    fichier = SORTIE / 'catalogue.json'
    catalogue = json.loads(fichier.read_text(encoding='utf-8')) if fichier.exists() else {}
    with ThreadPoolExecutor(4) as ex:
        catalogue.update(dict(ex.map(fabriquer, noms)))
    fichier.write_text(json.dumps(catalogue, ensure_ascii=False, indent=2), encoding='utf-8')
    for nom in noms:
        print(nom, catalogue[nom])
