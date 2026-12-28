// Film de demo.html, image par image et en transparence : node alertes/onde/filmer.mjs <dossier> [images: s:t,t…]
//   sans « images: », les quatre parties entières à 30 images par seconde ; avec, seulement ces instants (contrôle).
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { pathToFileURL } from 'node:url';
const [sortie, ...essais] = process.argv.slice(2); const PAGE = pathToFileURL(path.join(import.meta.dirname, 'demo.html')).href; const FPS = 30, VOIES = 6;
const port = 9300 + Math.floor(Math.random() * 500), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'onde-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--mute-audio', `--remote-debugging-port=${port}`, '--allow-file-access-from-files', '--hide-scrollbars', `--user-data-dir=${prof}`, 'about:blank'], { stdio: 'ignore' });
const dodo = (ms) => new Promise((r) => setTimeout(r, ms)); let ok; for (let i = 0; i < 60 && !ok; i++) { await dodo(150); ok = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json()).catch(() => null); }
const brancher = async (u) => { const ws = new WebSocket(u); await new Promise((r) => { ws.onopen = r; }); let n = 0; const a = new Map(); ws.onmessage = (m) => { const j = JSON.parse(m.data); a.get(j.id)?.(j.result ?? j.error); a.delete(j.id); }; return (method, params = {}) => new Promise((r) => { a.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); }); };
const nav = await brancher(ok.webSocketDebuggerUrl);
const ouvrir = async (s) => { const { targetId } = await nav('Target.createTarget', { url: 'about:blank', newWindow: true }); const cdp = await brancher(`ws://127.0.0.1:${port}/devtools/page/${targetId}`);
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }); await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }); await cdp('Page.enable'); await cdp('Page.navigate', { url: `${PAGE}?s=${s}` });
  const js = async (x) => { const e = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (e.exceptionDetails) throw new Error(`${s} : ${e.exceptionDetails.exception?.description || e.exceptionDetails.text}`); return e.result?.value; };
  for (let i = 0; i < 60 && !(await js("typeof poser==='function'&&document.readyState==='complete'").catch(() => false)); i++) await dodo(100); const duree = await js('pret'); const sons = await js('SONS');
  const photo = async (t, f) => { await js(`poser(${t});new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))`); const { data } = await cdp('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true }); fs.writeFileSync(f, Buffer.from(data, 'base64')); };
  return { photo, duree, sons, fermer: () => nav('Target.closeTarget', { targetId }) }; };
try {
  fs.mkdirSync(sortie, { recursive: true }); const taches = [];
  if (essais.length) for (const e of essais) { const [s, ts] = e.split(':'); taches.push([s, ts.split(',').map((t) => [Number(t), `${s}_${t}.png`])]); }
  else { const sons = {}; for (const s of ['1', '2', '3', 'pubs']) { const p = await ouvrir(s); sons[s] = { duree: p.duree, sons: p.sons }; await p.fermer(); fs.mkdirSync(path.join(sortie, s), { recursive: true }); const n = Math.round(p.duree * FPS); for (let i = 0; i < n; i += 110) taches.push([s, Array.from({ length: Math.min(110, n - i) }, (_, k) => [(i + k) / FPS, `${s}/${String(i + k).padStart(4, '0')}.png`])]); } fs.writeFileSync(path.join(sortie, 'sons.json'), JSON.stringify(sons)); }
  await Promise.all(Array.from({ length: Math.min(VOIES, taches.length) }, async () => { for (let x; (x = taches.shift());) { const p = await ouvrir(x[0]); for (const [t, f] of x[1]) await p.photo(t, path.join(sortie, f)); await p.fermer(); } }));
  console.log('filmé');
} catch (e) { console.log('ERREUR', e.message); process.exitCode = 1; }
await nav('Browser.close').catch(() => {}); chrome.kill(); process.exit();
