// Rend la transition « Le disque » (disque.html) en WebM transparent, 60 i/s, 1,5 s, avec son petit craquement :
//   node transitions/rendre_disque.mjs gaming|dev|roblox [fichier de sortie]
// OBS garde ouvert le fichier de la collection chargée : le remplacer OBS fermé.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const univers = process.argv[2] || 'gaming';
const sortie = path.resolve(process.argv[3] || path.join(ICI, `transition_${univers}_vinyle.webm`));
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const IMAGES = 90;
const FENETRES = 6; // autant de fenêtres se partagent les images
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'disque-'));
const port = 9900 + Math.floor(Math.random() * 90);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--mute-audio', `--remote-debugging-port=${port}`,
  '--allow-file-access-from-files', '--hide-scrollbars', `--user-data-dir=${path.join(dossier, 'profil')}`, 'about:blank'], { stdio: 'ignore' });
const dodo = (ms) => new Promise((r) => setTimeout(r, ms));
let infos;
for (let i = 0; i < 80 && !infos; i++) { await dodo(150); infos = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json()).catch(() => null); }
if (!infos) throw new Error('Chrome ne répond pas');

async function brancher(adresse) {
  const ws = new WebSocket(adresse);
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
  let n = 0;
  const attente = new Map();
  ws.onmessage = (m) => { const j = JSON.parse(m.data); if (!attente.has(j.id)) return; const [ok, ko] = attente.get(j.id); attente.delete(j.id); if (j.error) ko(new Error(j.error.message)); else ok(j.result); };
  return (method, params = {}) => new Promise((ok, ko) => { attente.set(++n, [ok, ko]); ws.send(JSON.stringify({ id: n, method, params })); });
}
const nav = await brancher(infos.webSocketDebuggerUrl);
await Promise.all(Array.from({ length: FENETRES }, async (_, f) => {
  const { targetId } = await nav('Target.createTarget', { url: 'about:blank', newWindow: true });
  const cdp = await brancher(`ws://127.0.0.1:${port}/devtools/page/${targetId}`);
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await cdp('Page.enable');
  await cdp('Page.navigate', { url: `file:///${ICI.replaceAll('\\', '/')}/disque.html?univers=${univers}` });
  await dodo(1500);
  await cdp('Runtime.evaluate', { expression: 'document.fonts.ready.then(()=>1)', awaitPromise: true });
  for (let i = f; i < IMAGES; i += FENETRES) {
    await cdp('Runtime.evaluate', { expression: `poser(${i / 60});new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`, awaitPromise: true });
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(dossier, `i_${String(i).padStart(3, '0')}.png`), Buffer.from(data, 'base64'));
  }
}));
chrome.kill();
const r = spawnSync(FFMPEG, ['-y', '-v', 'error', '-framerate', '60', '-i', path.join(dossier, 'i_%03d.png'), '-i', path.join(ICI, 'medias', 'craquement-transition.wav'),
  '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0', '-b:v', '0', '-crf', '26', '-row-mt', '1', '-cpu-used', '3', '-c:a', 'libopus', '-b:a', '96k', '-t', '1.5', sortie], { stdio: 'inherit' });
if (r.status) throw new Error('ffmpeg a échoué');
console.log(sortie, Math.round(fs.statSync(sortie).size / 1024), 'Ko');
await dodo(400);
fs.rmSync(dossier, { recursive: true, force: true });
process.exit(0);
