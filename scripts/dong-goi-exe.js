#!/usr/bin/env node
'use strict';
/*
 * ĐÓNG GÓI BẢN BÀN GIAO "Kế Toán Công Trình" — chạy không cần cài Node.js, offline.
 *
 *   npm run build:exe                                   → dist/KeToanCongTrinh/ kiểu PORTABLE (mặc định, xem dưới)
 *   npm run build:exe -- --kieu sea | ca-hai            → exe một file (Node SEA) ở dist/KeToanCongTrinh (sea) hoặc ...-exe (ca-hai)
 *   npm run build:exe -- --du-lieu <thư mục dữ liệu>    → kèm DuLieu/ là bộ dữ liệu SẠCH tạo từ thư mục đó (scripts/tao-du-lieu-sach.js)
 *        [--giu cai-dat,nha,ct,ncc]                       danh mục giữ lại (mặc định: cai-dat; vật tư / hạng mục / nhóm luôn giữ)
 *   --ra <thư mục>                                      thư mục ra (mặc định dist/KeToanCongTrinh; bị XÓA và tạo lại)
 *
 * PORTABLE: node\KeToanCongTrinh.exe = bản sao node.exe đang chạy script này (giữ chữ ký số OpenJS → Smart App Control của Windows 11
 *   không chặn), app\ = mã, KhoiDong.bat / lối tắt Desktop chạy `node\KeToanCongTrinh.exe app\khoi-chay.js`. Mã đọc được trong app\.
 * SEA: KeToanCongTrinh.exe chứa mã (nén) — cần Node ≥ 25.5 (`node --build-sea`). Ghép mã làm MẤT chữ ký số của node.exe nên phải tự ký
 *   (signtool + chứng chỉ ký mã) trước khi giao; chưa ký thì Smart App Control chặn (máy build này cũng bị chặn).
 * Gói gồm: server.js, package.json, lib/, public/, và các thư viện chạy (dependencies trong package.json, tự dò cả thư viện con) —
 * bỏ README / .d.ts / .map và exceljs/dist (bản cho trình duyệt). KHÔNG gồm scripts/ (công cụ sinh key, trợ lý AI…), tests/, data/.
 * Dữ liệu của khách nằm ở DuLieu\ cạnh KhoiDong.bat / exe. Khởi động: scripts/exe/khoi-chay.js (bắt buộc key kích hoạt).
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { nodeOk } = require('../lib/node-version');

const ROOT = path.join(__dirname, '..');
const TEN_EXE = 'KeToanCongTrinh.exe';
const BO_FILE = /(^|\/)(README|CHANGELOG|HISTORY)[^/]*$|\.md$|\.markdown$|\.d\.ts$|\.map$|\.ts$|(^|\/)\.[^/]+$|\.tsbuildinfo$/i;
// chỉ bỏ thư mục chắc chắn không phải mã chạy (đừng bỏ "doc", "test"…: exceljs có lib/doc là mã thật)
const BO_THU_MUC = /(^|\/)(\.github|\.vscode)(\/|$)/i;

function thamSo(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) o[argv[i].slice(2)] = true; else { o[argv[i].slice(2)] = v; i++; }
  }
  return o;
}

function duyet(dir, rel, out, loc) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((d) => {
    const r = rel ? rel + '/' + d.name : d.name;
    const f = path.join(dir, d.name);
    if (loc && !loc(r, d)) return;
    if (d.isDirectory()) duyet(f, r, out, loc);
    else if (d.isFile()) out.push(r);
  });
  return out;
}

// Thư viện chạy: tìm như require() của Node (node_modules gần nhất đi ngược lên tới gốc repo), đệ quy theo dependencies
function thuVienChay() {
  const daCo = new Map(); // thư mục gói → tên
  const tim = (ten, tu) => {
    let d = tu;
    for (;;) {
      const f = path.join(d, 'node_modules', ten, 'package.json');
      if (fs.existsSync(f)) return path.dirname(f);
      if (path.resolve(d) === path.resolve(ROOT)) return null;
      d = path.dirname(d);
    }
  };
  const them = (dir) => {
    const pk = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const deps = Object.assign({}, pk.dependencies || {}, pk.optionalDependencies || {});
    Object.keys(deps).forEach((ten) => {
      const g = tim(ten, dir);
      if (!g) { if (!(pk.optionalDependencies || {})[ten]) throw new Error('Thiếu thư viện ' + ten + ' (cần cho ' + pk.name + ')'); return; }
      if (daCo.has(g)) return;
      daCo.set(g, ten);
      them(g);
    });
  };
  them(ROOT);
  return Array.from(daCo.keys());
}

function danhSachFile() {
  const files = ['server.js', 'package.json'];
  duyet(path.join(ROOT, 'lib'), 'lib', files);
  duyet(path.join(ROOT, 'public'), 'public', files);
  thuVienChay().forEach((g) => {
    const rel = path.relative(ROOT, g).split(path.sep).join('/');
    duyet(g, rel, files, (r, d) => {
      const trong = r.slice(rel.length + 1);
      if (d.isDirectory()) return d.name !== 'node_modules' && !BO_THU_MUC.test(trong) && !(rel === 'node_modules/exceljs' && trong === 'dist');
      return !BO_FILE.test(trong) || /^LICEN[SC]E/i.test(d.name);
    });
  });
  return Array.from(new Set(files)).sort();
}

function dongGoi() {
  const files = danhSachFile();
  const bufs = [];
  const bang = files.map((rel) => {
    const b = fs.readFileSync(path.join(ROOT, rel));
    bufs.push(b);
    return [rel, b.length, crypto.createHash('sha256').update(b).digest('hex')];
  });
  const raw = Buffer.concat(bufs);
  return { bang, raw, gz: zlib.gzipSync(raw, { level: 9 }) };
}

function viet(f, dongs) { fs.writeFileSync(f, dongs.join('\r\n') + '\r\n'); }

// Biểu tượng, tạo lối tắt Desktop, hướng dẫn, dữ liệu sạch — dùng chung cho hai kiểu
function chepDiKem(ra, o, chayBang) {
  fs.copyFileSync(path.join(ROOT, 'public', 'img', 'bieu-tuong.ico'), path.join(ra, 'bieu-tuong.ico'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'tao-bieu-tuong.ps1'), path.join(ra, 'tao-bieu-tuong.ps1'));
  viet(path.join(ra, 'TaoBieuTuongDesktop.bat'), ['@echo off', 'chcp 65001 >nul', 'cd /d "%~dp0"',
    'rem Tao bieu tuong "Ke Toan Cong Trinh" tren Desktop, bam vao la mo phan mem.',
    'powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tao-bieu-tuong.ps1" -Goc "%~dp0."',
    'if errorlevel 1 (', '  echo   Khong tao duoc bieu tuong. Ban co the bam dup truc tiep ' + chayBang + '.', ') else (',
    '  echo   Da tao bieu tuong "Ke Toan Cong Trinh" tren man hinh Desktop.', ')', 'pause']);
  fs.copyFileSync(path.join(ROOT, 'HUONG_DAN_SU_DUNG.md'), path.join(ra, 'HUONG_DAN_SU_DUNG.md'));
  // sách hướng dẫn Excel có ảnh (tạo bằng scripts/huong-dan/tao-excel.js): có thì đưa vào gói
  const hdExcel = path.join(ROOT, 'tai-lieu', 'HUONG_DAN_SU_DUNG.xlsx');
  if (fs.existsSync(hdExcel)) fs.copyFileSync(hdExcel, path.join(ra, 'HUONG_DAN_SU_DUNG.xlsx'));
  if (o['du-lieu'] && o['du-lieu'] !== true) {
    const args = [path.join(ROOT, 'scripts', 'tao-du-lieu-sach.js'), '--nguon', path.resolve(o['du-lieu']), '--dich', path.join(ra, 'DuLieu')];
    if (o.giu && o.giu !== true) args.push('--giu', o.giu);
    execFileSync(process.execPath, args, { stdio: 'inherit' });
  } else {
    console.log('');
    console.log('  CHÚ Ý: gói này KHÔNG có thư mục DuLieu (không ghi --du-lieu).');
    console.log('  → Chỉ dùng để CẬP NHẬT máy đã cài (giải nén đè, DuLieu của khách giữ nguyên).');
    console.log('  → Cài MỚI mà mở gói này thì phần mềm tạo sổ TRỐNG: KHÔNG có vật tư, chỉ có hạng mục mặc định.');
    console.log('    Gói cài mới: npm run build:exe -- --du-lieu data');
    console.log('');
  }
}

function chuKyNode() {
  if (process.platform !== 'win32') return 'không kiểm (không phải Windows)';
  try {
    return execFileSync('powershell', ['-NoProfile', '-Command', '(Get-AuthenticodeSignature -LiteralPath $env:F).Status'],
      { encoding: 'utf8', env: Object.assign({}, process.env, { F: process.execPath }), windowsHide: true }).trim();
  } catch (e) { return 'không kiểm được'; }
}

function lamMoi(ra, o) {
  if (path.resolve(ra) === path.resolve(ROOT) || !path.basename(ra) || path.resolve(ROOT).startsWith(path.resolve(ra) + path.sep)) throw new Error('Thư mục ra không hợp lệ: ' + ra);
  // DuLieu đã được dùng (có sao lưu, nhật ký, key, logo… ngoài ketoan.db) = có thể là dữ liệu thử / thật: không tự xóa
  const dl = path.join(ra, 'DuLieu');
  if (fs.existsSync(dl) && fs.readdirSync(dl).some((f) => f !== 'ketoan.db') && !o['xoa-du-lieu-cu']) {
    throw new Error('Thư mục ' + dl + ' đã được dùng (có dữ liệu nhập vào, sao lưu hoặc key). Build lại sẽ XÓA nó.\n' +
      '  Chép nó ra chỗ khác nếu cần giữ, rồi chạy lại với --xoa-du-lieu-cu (hoặc chọn thư mục ra khác bằng --ra).');
  }
  try { fs.rmSync(ra, { recursive: true, force: true, maxRetries: 3 }); } catch (e) {
    if (e.code === 'EPERM' || e.code === 'EBUSY') {
      throw new Error('Không xóa được ' + ra + ' — phần mềm đang chạy từ thư mục này (cửa sổ KhoiDong.bat) hoặc có file trong đó đang mở. Đóng chúng rồi build lại.');
    }
    throw e;
  }
  fs.mkdirSync(ra, { recursive: true });
}

// PORTABLE: node\KeToanCongTrinh.exe (node.exe chính thức, giữ chữ ký số) + app\ (mã) + KhoiDong.bat
function dongPortable(ra, o) {
  lamMoi(ra, o);
  const files = danhSachFile();
  files.forEach((rel) => {
    const f = path.join(ra, 'app', rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), f);
  });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'exe', 'khoi-chay.js'), path.join(ra, 'app', 'khoi-chay.js'));
  fs.mkdirSync(path.join(ra, 'node'));
  fs.copyFileSync(process.execPath, path.join(ra, 'node', 'KeToanCongTrinh.exe'));
  const lic = path.join(path.dirname(process.execPath), 'LICENSE');
  if (fs.existsSync(lic)) fs.copyFileSync(lic, path.join(ra, 'node', 'LICENSE-nodejs.txt'));
  else {
    // bộ cài Node cho Windows không kèm file LICENSE: ghi thông báo giấy phép MIT (bắt buộc khi phân phối lại node.exe)
    viet(path.join(ra, 'node', 'LICENSE-nodejs.txt'), ['KeToanCongTrinh.exe trong thư mục này là node.exe ' + process.versions.node + ' (https://nodejs.org) đổi tên, không sửa đổi.', '',
      'Node.js is licensed for use as follows:', '', 'Copyright Node.js contributors. All rights reserved.', '',
      'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:', '',
      'The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.', '',
      'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.', '',
      'Node.js bundles third-party components under their own licenses; full text: https://github.com/nodejs/node/blob/v' + process.versions.node + '/LICENSE']);
  }
  viet(path.join(ra, 'KhoiDong.bat'), ['@echo off', 'chcp 65001 >nul', 'title Ke Toan Cong Trinh - Phan mem ke toan', 'cd /d "%~dp0"',
    'rem Ban ban giao: Node.js nam san trong thu muc node (khong can cai). Du lieu o thu muc DuLieu.',
    '"%~dp0node\\KeToanCongTrinh.exe" "%~dp0app\\khoi-chay.js" %*']);
  chepDiKem(ra, o, 'KhoiDong.bat');
  const ck = chuKyNode();
  console.log('Portable: ' + ra + ' (' + files.length + ' file mã; node.exe ' + process.versions.node + ', chữ ký số: ' + ck + ')');
  if (ck !== 'Valid' && process.platform === 'win32') console.log('  CẢNH BÁO: node.exe dùng để đóng gói không có chữ ký hợp lệ — Smart App Control có thể chặn. Hãy build bằng Node cài từ nodejs.org.');
}

// SEA: một file KeToanCongTrinh.exe (chưa ký số — phải ký bằng signtool trước khi giao)
function dongSea(ra, o) {
  const help = execFileSync(process.execPath, ['--help'], { encoding: 'utf8' });
  if (!/--build-sea/.test(help)) throw new Error('Node ' + process.versions.node + ' chưa có --build-sea (cần Node ≥ 25.5, ví dụ 26.x).');
  lamMoi(ra, o);
  const tam = path.join(path.dirname(ra), '.tam-dong-goi');
  fs.rmSync(tam, { recursive: true, force: true });
  fs.mkdirSync(tam, { recursive: true });
  const phienBan = require('../package.json').version;
  const { bang, raw, gz } = dongGoi();
  const hashGoi = crypto.createHash('sha256').update(raw).digest('hex');
  fs.writeFileSync(path.join(tam, 'app.bin'), gz);
  fs.writeFileSync(path.join(tam, 'bang-ke.json'), JSON.stringify({ phienBan, ngayBuild: new Date().toISOString(), node: process.versions.node, hashGoi, files: bang }));
  const exe = path.join(ra, TEN_EXE);
  const fCauHinh = path.join(tam, 'sea-config.json');
  fs.writeFileSync(fCauHinh, JSON.stringify({
    main: path.join(ROOT, 'scripts', 'exe', 'khoi-chay.js'), output: exe, disableExperimentalSEAWarning: true, useSnapshot: false, useCodeCache: false,
    assets: { 'app.bin': path.join(tam, 'app.bin'), 'bang-ke.json': path.join(tam, 'bang-ke.json') }
  }, null, 2));
  console.log('Gói mã: ' + bang.length + ' file, ' + (raw.length / 1048576).toFixed(1) + ' MB → nén ' + (gz.length / 1048576).toFixed(1) + ' MB');
  execFileSync(process.execPath, ['--build-sea', fCauHinh], { stdio: 'inherit' });
  fs.rmSync(tam, { recursive: true, force: true });
  if (!fs.existsSync(exe)) throw new Error('Không tạo được ' + exe);
  chepDiKem(ra, o, TEN_EXE);
  console.log('SEA: ' + exe + ' (' + (fs.statSync(exe).size / 1048576).toFixed(0) + ' MB). CHƯA KÝ SỐ: Windows 11 bật Smart App Control sẽ chặn —');
  console.log('  ký trước khi giao: signtool sign /fd sha256 /tr http://timestamp.digicert.com /td sha256 /f <chung-chi.pfx> /p <mật khẩu> "' + exe + '"');
}

function main() {
  const o = thamSo(process.argv.slice(2));
  if (!nodeOk(process.versions.node)) throw new Error('Node ' + process.versions.node + ' không dùng được cho phần mềm (cần ≥ 24.16 / ≥ 26.1).');
  const kieu = o.kieu && o.kieu !== true ? o.kieu : 'portable';
  if (!['portable', 'sea', 'ca-hai'].includes(kieu)) throw new Error('--kieu phải là portable, sea hoặc ca-hai');
  const ra = path.resolve(o.ra && o.ra !== true ? o.ra : path.join(ROOT, 'dist', 'KeToanCongTrinh'));
  if (kieu === 'portable' || kieu === 'ca-hai') dongPortable(ra, o);
  if (kieu === 'sea') dongSea(ra, o);
  if (kieu === 'ca-hai') dongSea(ra + '-exe', o);
  console.log('Bàn giao cả thư mục (nén zip). Khách giải nén ra chỗ ghi được (không phải Program Files), chạy TaoBieuTuongDesktop.bat một lần rồi mở bằng biểu tượng.');
}

try { main(); } catch (e) { console.error('Lỗi đóng gói: ' + e.message); process.exitCode = 1; }
