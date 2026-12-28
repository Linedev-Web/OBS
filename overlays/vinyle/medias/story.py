"""Fabrique les fichiers de la story Instagram qui annonce le live (2026-12-28), dessinée par le cockpit
(Pilotage, src/lib/image-annonce.tsx). Son moteur de dessin ne lit ni le WebM, ni le WebP, ni les polices variables, et
ne sait pas fondre une texture dans une couleur : tout est donc préparé ici, une fois.

    python overlays/vinyle/medias/story.py

- story-fond.jpg              : une image du film de l'écran Démarrage, cadrée comme sur TikTok (vertical.html), 1080 × 1920.
- story-obi-<ambiance>.jpg    : la bande de papier de chaque habillage (gaming, dev, roblox), mêmes couleurs que vinyle.css.
- ../polices/libre-franklin-<graisse>.ttf : Libre Franklin en graisses fixes, tirées de la police variable.
"""
import pathlib
import shutil
import subprocess
import numpy as np
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from PIL import Image

ICI = pathlib.Path(__file__).parent
POLICES = ICI.parent / 'polices'
FFMPEG = shutil.which('ffmpeg') or next(iter(sorted(pathlib.Path.home().glob('AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg*/**/bin/ffmpeg.exe'))), None)
OBI = {'gaming': '#D9A33B', 'dev': '#D3C894', 'roblox': '#E3A48F'}      # --obi de vinyle.css
LARGEUR, HAUTEUR = 1080, 1920
OBI_HAUTEUR = 560


def fond():
    subprocess.run([str(FFMPEG), '-v', 'error', '-y', '-ss', '2', '-i', str(ICI / 'demarrage.webm'), '-frames:v', '1', '-q:v', '2',
                    '-vf', f'scale=3413:{HAUTEUR}:flags=lanczos,crop={LARGEUR}:{HAUTEUR}:1690:0', str(ICI / 'story-fond.jpg')], check=True)


def obi(nom, couleur):
    """Le carton posé en « overlay » sur l’aplat, comme background-blend-mode dans vinyle.css."""
    grain = np.asarray(Image.open(ICI / 'carton.png').convert('RGB')).astype('float32') / 255
    grain = np.tile(grain, (1, 2, 1))[:OBI_HAUTEUR, :LARGEUR]
    base = np.array([int(couleur[i:i + 2], 16) for i in (1, 3, 5)], dtype='float32') / 255
    base = np.broadcast_to(base, grain.shape)
    papier = np.where(base <= .5, 2 * base * grain, 1 - 2 * (1 - base) * (1 - grain))
    Image.fromarray((papier * 255).round().clip(0, 255).astype('uint8')).save(ICI / f'story-obi-{nom}.jpg', quality=93)


def police(graisse):
    fixe = instancer.instantiateVariableFont(TTFont(POLICES / 'libre-franklin.ttf'), {'wght': graisse})
    fixe.save(POLICES / f'libre-franklin-{graisse}.ttf')


fond()
for ambiance, teinte in OBI.items():
    obi(ambiance, teinte)
for graisse in (500, 700):
    police(graisse)
for f in [*sorted(ICI.glob('story-*.jpg')), *sorted(POLICES.glob('libre-franklin-*.ttf'))]:
    print(f.name, f.stat().st_size // 1024, 'Ko')
