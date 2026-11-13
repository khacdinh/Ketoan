// Chụp ảnh các màn hình của phần mềm (Chrome không đầu qua CDP) → <ra>/<tên>.png. Dùng: node chup-anh.js <thư mục ảnh>. Cần server demo ở cổng 3981 (xem tao-excel.js).
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

const CHROME = path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe');
const RA = process.argv[2];
const BASE = 'http://127.0.0.1:3981/';
const W = 1440, H = 860;

const MAN_HINH = require('./danh-sach-man-hinh.js');

const cho = (ms) => new Promise((r) => setTimeout(r, ms));
function getJson(url) {
  return new Promise((resolve, reject) => http.get(url, (res) => { let s = ''; res.on('data', (c) => { s += c; }); res.on('end', () => { try { resolve(JSON.parse(s)); } catch (e) { reject(e); } }); }).on('error', reject));
}

(async () => {
  fs.mkdirSync(RA, { recursive: true });
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'chup-'));
  const ch = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9333', '--user-data-dir=' + prof, '--hide-scrollbars', '--no-first-run', '--disable-gpu', '--force-device-scale-factor=1', '--window-size=' + W + ',' + H, 'about:blank'], { stdio: ['ignore', 'pipe', 'pipe'] });
  ch.stdout.resume(); ch.stderr.resume();
  let targets;
  for (let i = 0; i < 40; i++) { try { targets = await getJson('http://127.0.0.1:9333/json'); if (targets.length) break; } catch (e) { /* chưa sẵn sàng */ } await cho(250); }
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0;
  const wait = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } };
  const send = (method, params) => new Promise((resolve, reject) => { const i = ++id; wait.set(i, (d) => (d.error ? reject(new Error(method + ': ' + d.error.message)) : resolve(d.result))); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error('JS: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text)); return r.result.value; };
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: BASE });
  await cho(2500);

  for (const m of MAN_HINH) {
    try {
      await ev('location.hash=' + JSON.stringify(m.hash) + ';1');
      await cho(m.cho || 1500);
      if (m.hanhDong) { await ev(m.hanhDong); await cho(m.choSau || 900); }
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(RA, m.ten + '.png'), Buffer.from(shot.data, 'base64'));
      console.log('ok', m.ten);
      if (m.dong) { await ev(m.dong); await cho(400); }
    } catch (e) { console.log('LỖI', m.ten, e.message); }
  }
  ws.close();
  ch.kill();
  setTimeout(() => process.exit(0), 500);
})();
