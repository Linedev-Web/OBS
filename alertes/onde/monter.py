"""Monte la démo des alertes « onde » : images de filmer.mjs posées sur un vrai live du client (jeu seul, aucune voix), ses vrais
sons d'alerte, un zoom sur la caméra au moment de la deuxième alerte.

    python alertes/onde/monter.py <dossier de filmer.mjs> <vidéo de sortie>
"""
import json
import os
import pathlib
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

FILM, SORTIE = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
FF = os.environ.get('FFMPEG', 'ffmpeg')
RUSH = 'D:/Stream/Rush/2026-12-28 12-50-35.mkv'           # lu seulement ; piste 3 = jeu seul
LOFI = pathlib.Path(__file__).parent.parent / 'sons' / 'lofi'
CARTE = 1.9
# partie : (seconde du rush, son du jeu en dB, zoom (x, y, grossissement, début, fin))
PARTIES = {'jeu': (3182.2, 9, (1696, 860, 2.1, 7.0, 13.2)), 'pubs': (2331.5, 12, None)}


def monter(p):
    debut, gain, zoom = PARTIES[p]
    info = json.loads((FILM / 'sons.json').read_text(encoding='utf-8'))[p]
    d, sons = info['duree'], info['sons']
    # L'ancien cadre du live (enregistré dans l'image) se verrait à travers la carte : on le recouvre avec le jeu d'à côté.
    v = ('[0:v]fps=30,delogo=x=1796:y=736:w=108:h=43,format=yuv444p,split=5[j][h][l][r][b];'
         '[h]crop=400:60:1496:718,vflip[h];[l]crop=9:226:1486:834[l];[r]crop=9:226:1895:834[r];[b]crop=400:9:1496:1060[b];'
         '[j][h]overlay=1496:777[j];[j][l]overlay=1495:834[j];[j][r]overlay=1888:834[j];[j][b]overlay=1496:1052[j];'
         '[j][1:v]overlay=0:0:format=auto,format=yuv420p[k]')
    if zoom:
        x, y, z, a, b = zoom
        s = lambda t0: f'(clip((on/30-{t0})/0.9,0,1)*clip((on/30-{t0})/0.9,0,1)*(3-2*clip((on/30-{t0})/0.9,0,1)))'
        v += (f";[k]scale=3840:2160,zoompan=z='1+{z - 1}*{s(a)}*(1-{s(b)})':x='clip({2 * x}-iw/zoom/2,0,iw-iw/zoom)':y='clip({2 * y}-ih/zoom/2,0,ih-ih/zoom)':d=1:s=1920x1080:fps=30,format=yuv420p[v]")
    else:
        v += ';[k]format=yuv420p[v]'
    a = f"[0:a:2]aresample=48000,volume={gain}dB,volume='if(lt(t,{CARTE}),0,min(1,(t-{CARTE})/0.4)*min(1,({d}-t)/0.4))':eval=frame[g]"
    entrees = ['-hwaccel', 'cuda', '-ss', str(debut), '-t', str(d), '-i', RUSH, '-framerate', '30', '-i', str(FILM / p / '%04d.png')]
    for i, (t, nom) in enumerate(sons):
        entrees += ['-i', str(LOFI / f'{nom}.mp3')]
        a += f';[{i + 2}:a]aresample=48000,volume=-1.5dB,adelay={int(t * 1000)}:all=1[s{i}]'
    a += ';[g]' + ''.join(f'[s{i}]' for i in range(len(sons))) + f'amix=inputs={len(sons) + 1}:normalize=0:duration=first,alimiter=limit=0.89:level=0,apad=whole_dur={d}[a]'
    f = FILM / f'{p}.mp4'
    subprocess.run([FF, '-v', 'error', '-y', *entrees, '-filter_complex', f'{v};{a}', '-map', '[v]', '-map', '[a]', '-t', str(d), '-c:v', 'h264_nvenc', '-preset', 'p5', '-cq', '24', '-b:v', '0', '-maxrate', '7M', '-bufsize', '14M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', str(f)], check=True)
    return f


with ThreadPoolExecutor(4) as ex:
    faits = list(ex.map(monter, PARTIES))
liste = FILM / 'liste.txt'
liste.write_text('\n'.join(f"file '{f.as_posix()}'" for f in faits), encoding='utf-8')
SORTIE.parent.mkdir(parents=True, exist_ok=True)
subprocess.run([FF, '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(liste), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', str(SORTIE)], check=True)
