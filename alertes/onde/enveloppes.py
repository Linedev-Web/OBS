"""L'énergie des sons d'alerte dans le temps, pour que l'onde suive vraiment la musique (le client, 2026-12-28 : « une courbe
de son […] une onde par rapport à la musique »). Trois bandes (grave, médium, aigu), 30 mesures par seconde, de 0 à 99.
Calculé d'avance : un widget StreamElements n'a pas toujours le droit d'analyser un son qu'il joue.

    D:\\Stream\\Clone\\.venv\\Scripts\\python.exe alertes\\onde\\enveloppes.py     →  alertes/onde/enveloppes.js
"""
import json
import os
import pathlib
import subprocess

import numpy as np
from scipy.signal import butter, sosfiltfilt

ICI = pathlib.Path(__file__).parent
FE, PAR_S = 24000, 30
BANDES = [(60, 220), (220, 1800), (1800, 9000)]


def mesurer(f):
    brut = subprocess.run([os.environ.get('FFMPEG', 'ffmpeg'), '-v', 'error', '-i', str(f), '-ac', '1', '-ar', str(FE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(brut, np.float32).astype(float)
    pas, sortie = FE // PAR_S, []
    for bas, haut in BANDES:
        y = sosfiltfilt(butter(3, [bas, haut], 'bandpass', fs=FE, output='sos'), x)
        e = np.sqrt([(y[i:i + pas * 2] ** 2).mean() for i in range(0, len(y) - pas, pas)])
        e = np.clip(e / (np.percentile(e, 96) + 1e-9), 0, 1) ** .8
        doux = np.zeros_like(e)                       # monte vite, redescend doucement : une corde pincée
        for i, v in enumerate(e):
            doux[i] = v if i == 0 or v > doux[i - 1] else doux[i - 1] + (v - doux[i - 1]) * .28
        sortie.append([int(round(v * 99)) for v in doux])
    return {'d': round(len(x) / FE, 2), 'b': sortie}


sons = {f.stem: mesurer(f) for f in sorted((ICI.parent / 'sons' / 'lofi').glob('*.mp3'))}
(ICI / 'enveloppes.js').write_text('// Écrit par enveloppes.py : ne pas modifier à la main.\nwindow.ENVELOPPES = ' + json.dumps(sons, separators=(',', ':')) + ';\n', encoding='utf-8')
print(len(sons), 'sons', {k: v['d'] for k, v in sons.items()})
