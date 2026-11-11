'use strict';
/*
 * Chương trình khởi động của bản BÀN GIAO (tạo bởi scripts/dong-goi-exe.js). Chỉ dùng module có sẵn của Node. Hai kiểu:
 *
 * - PORTABLE (mặc định): <gốc>\node\KeToanCongTrinh.exe (chính node.exe chính thức, còn chữ ký số OpenJS nên Smart App Control của
 *   Windows 11 không chặn) chạy <gốc>\app\khoi-chay.js (file này). Mã nằm ở <gốc>\app.
 * - SEA (--kieu sea): file này là "main" của KeToanCongTrinh.exe (Node single executable). Mã nằm trong tài nguyên "app.bin" (gzip)
 *   và được bung ra %LOCALAPPDATA%\KeToanCongTrinh\ma-nguon\<phiên bản>-<hash>; mỗi lần chạy so SHA-256 từng file với bảng kê
 *   "bang-ke.json" gắn trong exe, thiếu / bị sửa thì bung lại. exe này KHÔNG có chữ ký số → phải tự ký (signtool) trước khi giao,
 *   nếu không Smart App Control chặn.
 *
 * Cả hai: dữ liệu ở KETOAN_DATA nếu có, không thì thư mục "DuLieu" ở <gốc> (cạnh exe / cạnh KhoiDong.bat); bắt buộc key kích hoạt
 * (KETOAN_BAN_DONG_GOI=1, xem lib/banQuyen.js). Tham số: --ma-may (in mã máy), --phien-ban, --no-open.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const Module = require('module');
const { spawnSync } = require('child_process');

let sea = null;
try { sea = require('node:sea'); if (!sea.isSea()) sea = null; } catch (e) { sea = null; }

const coCuaSo = process.platform === 'win32' && process.stdout.isTTY;
// Lỗi khi khởi động (thư mục chỉ đọc, dữ liệu hỏng…): giữ cửa sổ lại để người dùng đọc được thông báo
process.on('exit', (code) => {
  if (code && coCuaSo) { try { spawnSync('cmd', ['/c', 'pause'], { stdio: 'inherit' }); } catch (e) { /* bỏ qua */ } }
});

function dung(msg) {
  console.error('');
  console.error('  ' + msg);
  console.error('');
  process.exit(1);
}

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/* ---------------- kiểu SEA: bung mã từ exe ---------------- */
function conNguyen(dir, bk) {
  try {
    for (const [rel, size, h] of bk.files) {
      const f = path.join(dir, rel);
      if (fs.statSync(f).size !== size || sha(fs.readFileSync(f)) !== h) return false;
    }
    return true;
  } catch (e) { return false; }
}

function bung(dich, bk) {
  const raw = zlib.gunzipSync(Buffer.from(sea.getRawAsset('app.bin')));
  if (sha(raw) !== bk.hashGoi) throw new Error('Gói mã trong exe bị hỏng (sai mã kiểm tra). Hãy chép lại file exe.');
  let pos = 0;
  for (const [rel, size, h] of bk.files) {
    const buf = raw.subarray(pos, pos + size);
    pos += size;
    if (sha(buf) !== h) throw new Error('Gói mã trong exe bị hỏng ở ' + rel);
    const f = path.join(dich, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, buf);
  }
}

function maTuSea() {
  const bk = JSON.parse(sea.getAsset('bang-ke.json', 'utf8'));
  const goc = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'KeToanCongTrinh', 'ma-nguon');
  const ten = bk.phienBan + '-' + bk.hashGoi.slice(0, 12);
  const dir = path.join(goc, ten);
  if (!conNguyen(dir, bk)) {
    const tam = dir + '.dang-bung-' + process.pid;
    fs.rmSync(tam, { recursive: true, force: true });
    bung(tam, bk);
    fs.rmSync(dir, { recursive: true, force: true });
    try { fs.renameSync(tam, dir); } catch (e) {
      fs.rmSync(tam, { recursive: true, force: true }); // cửa sổ khác vừa bung xong cùng lúc: dùng bản đó nếu nguyên vẹn
      if (!conNguyen(dir, bk)) throw e;
    }
  }
  // xóa mã của các phiên bản exe cũ (đang được cửa sổ khác dùng thì để lần sau)
  setTimeout(() => {
    try { fs.readdirSync(goc).forEach((d) => { if (d !== ten) { try { fs.rmSync(path.join(goc, d), { recursive: true, force: true }); } catch (e) { /* đang dùng */ } } }); } catch (e) { /* bỏ qua */ }
  }, 5000).unref();
  return { appDir: dir, goc: path.dirname(process.execPath), phienBan: bk.phienBan + ' (' + bk.ngayBuild + ')' };
}

/* ---------------- kiểu portable: mã nằm ngay cạnh file này ---------------- */
function maPortable() {
  let pb = '';
  try { pb = require(path.join(__dirname, 'package.json')).version; } catch (e) { /* không có */ }
  return { appDir: __dirname, goc: path.dirname(__dirname), phienBan: pb };
}

let ma;
try { ma = sea ? maTuSea() : maPortable(); } catch (e) { dung('Không chuẩn bị được phần mềm: ' + e.message); }

// Bản bàn giao: luôn bắt kích hoạt, không nhận các biến môi trường chỉ dành cho kiểm thử
process.env.KETOAN_BAN_DONG_GOI = '1';
delete process.env.KETOAN_KHOA_CONG_KHAI;
delete process.env.KETOAN_MA_MAY_GIA;
delete process.env.KETOAN_CHO_NODE_CU;

const req = Module.createRequire(path.join(ma.appDir, 'server.js'));

if (process.argv.includes('--ma-may')) { console.log(req('./lib/banQuyen').maMay()); process.exit(0); }
if (process.argv.includes('--phien-ban')) { console.log(ma.phienBan + ' — Node ' + process.versions.node); process.exit(0); }

const dataDir = process.env.KETOAN_DATA || path.join(ma.goc, 'DuLieu');
try {
  fs.mkdirSync(dataDir, { recursive: true });
  const thu = path.join(dataDir, '.thu-ghi-' + process.pid);
  fs.writeFileSync(thu, '');
  fs.unlinkSync(thu);
} catch (e) {
  dung('Không ghi được vào thư mục dữ liệu ' + dataDir + ' (' + (e.code || e.message) + ').\n' +
    '  Hãy chép cả thư mục phần mềm ra chỗ ghi được, ví dụ D:\\KeToanCongTrinh hoặc Documents (không đặt trong Program Files).');
}
process.env.KETOAN_DATA = dataDir;

req('./server.js');
