"""Fabrique les images de l'habillage « vinyle » (2026-12-28) : le disque et l'usure du carton. Rien de téléchargé.

    python overlays/vinyle/medias/fabriquer.py

- disque.png  : un 33 tours vu de face, 1400 px, sans rond central (posé par la page). Reflets fixes : dans la vraie vie la
                lumière ne tourne pas avec le disque.
- sillons.png : les petites irrégularités du pressage, qui, elles, tournent avec le disque.
- carton.png  : le grain et l'usure d'une vieille pochette, en gris moyen, à poser en « overlay » sur un aplat.
- marque.png  : la marque ronde que le disque finit par laisser sur sa pochette (blanc, transparent).
- tranche.png : le carton blanchi des bords (blanc, transparent), pour une bande horizontale.
"""
import pathlib
import numpy as np
from PIL import Image, ImageFilter

ICI = pathlib.Path(__file__).parent
g = np.random.default_rng(33)


def bruit(h, l, *echelles):
    """Bruit doux : plusieurs tailles de taches superposées, ramené entre -1 et 1."""
    t = np.zeros((h, l))
    for taille, poids in echelles:
        petit = g.normal(size=(max(2, h // taille + 2), max(2, l // taille + 2))).astype('float32')
        im = Image.fromarray(petit).resize((l, h), Image.BICUBIC)
        t += poids * np.asarray(im)
    return t / np.abs(t).max()


def ecrit(nom, rgba):
    Image.fromarray(np.clip(rgba, 0, 255).astype('uint8')).save(ICI / nom, optimize=True)
    print(nom, (ICI / nom).stat().st_size // 1024, 'Ko')


def disque(n=1400):
    s = n * 2
    y, x = np.mgrid[0:s, 0:s].astype('float32')
    c = s / 2 - .5
    r = np.hypot(x - c, y - c) / (s / 2)
    a = np.arctan2(y - c, x - c)
    k = (r * 4000).astype(int).clip(0, 4099)
    # Chaque sillon a sa teinte ; les plages (entre deux morceaux) sont lisses et plus sombres.
    fin = g.normal(size=4100)
    large = np.asarray(Image.fromarray(g.normal(size=(1, 160)).astype('float32')).resize((4100, 1), Image.BICUBIC))[0]
    plages = np.zeros(4100)
    for p in (.47, .575, .69, .79, .885):
        plages += np.exp(-((np.arange(4100) / 4000 - p) / .0032) ** 2)
    base = 15 + 2.0 * fin[k] + 3.2 * large[k] - 6 * plages[k]
    # Deux reflets opposés, en éventail, comme une lampe de salon au-dessus de la platine ; un second, plus pâle.
    def eventail(angle, largeur):
        d = np.abs(np.angle(np.exp(2j * (a - angle)))) / 2
        return np.exp(-(d / largeur) ** 2)
    reflet = 78 * eventail(-1.02, .17) + 30 * eventail(-1.02, .42) + 26 * eventail(.55, .13)
    reflet *= (1 + .34 * fin[k] * .5 + .30 * large[k]) * (1 - .75 * plages[k].clip(0, 1))
    gris = base + reflet * np.clip((r - .3) / .1, 0, 1)
    gris = np.where(r < .355, 13 + reflet * .16, gris)                      # cire lisse autour du rond central
    gris = np.where(r > .972, 20 + 46 * eventail(-1.02, .3) + 20 * eventail(.55, .2), gris)  # bourrelet du bord
    rgb = np.stack([gris * 1.03, gris * .99, gris * .95], -1)
    alpha = np.clip((1 - r) * s / 4, 0, 1) * 255
    im = Image.fromarray(np.dstack([np.clip(rgb, 0, 255), alpha]).astype('uint8')).resize((n, n), Image.LANCZOS)
    im.save(ICI / 'disque.png', optimize=True)
    print('disque.png', (ICI / 'disque.png').stat().st_size // 1024, 'Ko')


def sillons(n=1000):
    y, x = np.mgrid[0:n, 0:n].astype('float32')
    c = n / 2 - .5
    r = np.hypot(x - c, y - c) / (n / 2)
    a = np.arctan2(y - c, x - c)
    v = np.zeros((n, n))
    for _ in range(70):                                                      # traces de lecture : de courts arcs clairs
        r0, a0, long = g.uniform(.38, .95), g.uniform(-np.pi, np.pi), g.uniform(.05, .5)
        d = np.abs(np.angle(np.exp(1j * (a - a0))))
        v += g.uniform(.2, 1) * np.exp(-((r - r0) / .0016) ** 2) * np.exp(-(d / long) ** 2)
    alpha = np.clip(v, 0, 1) * 70 * (r < .96)
    ecrit('sillons.png', np.dstack([np.full((n, n), 235)] * 3 + [alpha]))


def carton(n=960):
    """Se répète sans couture : le bruit est adouci sur un tore (FFT), donc les bords se rejoignent."""
    fy, fx = np.meshgrid(np.fft.fftfreq(n), np.fft.fftfreq(n), indexing='ij')
    f = np.hypot(fx, fy)
    doux = lambda taille: (lambda v: v / v.std())(np.fft.ifft2(np.fft.fft2(g.normal(size=(n, n))) * np.exp(-(f * taille) ** 2)).real)
    v = 128 + g.normal(size=(n, n)) * 7 + doux(5) * 8 + doux(60) * 5 + doux(260) * 7
    ecrit('carton.png', np.dstack([v, v, v]))


def marque(n=1000):
    y, x = np.mgrid[0:n, 0:n].astype('float32')
    c = n / 2
    r = np.hypot(x - c, y - c) / c
    usure = np.clip(bruit(n, n, (60, 1), (14, .9), (4, .8)) * 1.7 + .25, 0, 1)
    anneau = np.exp(-((r - .93) / .012) ** 2) + .55 * np.exp(-((r - .885) / .03) ** 2)
    rond = .45 * np.exp(-((r - .32) / .01) ** 2)
    ecrit('marque.png', np.dstack([np.full((n, n), 255)] * 3 + [(anneau + rond) * usure * 120]))


def tranche(l=1400, h=60):
    y = np.arange(h)[:, None] / h
    bord = np.exp(-(y / .1) ** 2) + np.exp(-((1 - y) / .1) ** 2)
    usure = np.clip(bruit(h, l, (50, 1), (9, 1), (3, .8)) * 2.2 - .25, 0, 1)
    ecrit('tranche.png', np.dstack([np.full((h, l), 255)] * 3 + [bord * usure * 190]))


disque(); sillons(); carton(); marque(); tranche()
