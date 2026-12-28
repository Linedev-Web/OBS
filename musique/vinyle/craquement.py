"""Le craquement d'un vieux disque, fabriqué ici (aucun son téléchargé, donc aucun droit à payer).

    python musique/vinyle/craquement.py

- craquement.wav (54 s, se boucle) : à mélanger sous la musique d'attente.
- ../../transitions/medias/craquement-transition.wav (1,5 s) : le diamant qui se pose, pour la transition.
"""
import pathlib
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

ICI = pathlib.Path(__file__).parent
FE = 48000
g = np.random.default_rng(1967)


def filtre(x, bas, haut):
    return sosfilt(butter(2, [bas, haut], 'bandpass', fs=FE, output='sos'), x, axis=0)


def craquements(duree, par_seconde, fort):
    n = int(duree * FE)
    piste = np.zeros((n, 2))
    for _ in range(g.poisson(par_seconde * duree)):
        p = g.integers(0, n - 900)
        long = int(g.uniform(20, 160))
        coup = g.normal(size=long) * np.exp(-np.arange(long) / (long / 5))
        ampli = fort * g.pareto(2.6) * .22
        cote = g.uniform(.35, .65)
        piste[p:p + long, 0] += coup * min(ampli, fort) * cote * 2
        piste[p:p + long, 1] += coup * min(ampli, fort) * (1 - cote) * 2
    return filtre(piste, 700, 7500)


def fond(duree):
    n = int(duree * FE)
    t = np.arange(n) / FE
    souffle = filtre(g.normal(size=(n, 2)), 900, 6500) * .010
    tour = 1 + .35 * np.sin(2 * np.pi * t / 1.8)[:, None]        # la poussière repasse à chaque tour (33 tours : 1,8 s)
    ronron = filtre(g.normal(size=(n, 2)), 38, 90) * .012
    return souffle * tour + ronron


def ecrit(chemin, x):
    wavfile.write(chemin, FE, (np.clip(x, -1, 1) * 32767).astype('int16'))
    print(chemin.name, round(len(x) / FE, 1), 's', round(20 * np.log10(np.sqrt((x ** 2).mean())), 1), 'dB')


DUREE = 54.0                                                       # 30 tours juste : la boucle ne s'entend pas
x = fond(DUREE + 1) + craquements(DUREE + 1, 13, .34)
k = np.linspace(0, 1, FE)[:, None]
x[:FE] = x[:FE] * k + x[-FE:] * (1 - k)
ecrit(ICI / 'craquement.wav', x[:-FE])

y = fond(1.5) * 1.2 + craquements(1.5, 26, .30)
t = np.arange(len(y)) / FE
pose = filtre(g.normal(size=(len(y), 2)), 160, 900) * np.exp(-((t - .12) / .035) ** 2)[:, None] * .22      # le diamant touche le disque
y = (y * np.clip(t / .06, 0, 1)[:, None] + pose) * np.clip((1.5 - t) / .45, 0, 1)[:, None]
ecrit(ICI.parent.parent / 'transitions' / 'medias' / 'craquement-transition.wav', y * .8)
