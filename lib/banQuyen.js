'use strict';
/*
 * BẢN QUYỀN — key kích hoạt ký bằng chữ ký số Ed25519.
 *
 * - Người bán giữ khóa bí mật (KHÔNG nằm trong repo, mặc định %USERPROFILE%\.ketoan-ban-quyen\khoa-bi-mat.pem) và sinh key bằng
 *   scripts/tao-key.js. Phần mềm chỉ chứa khóa công khai (lib/banQuyenKhoa.js) nên chỉ KIỂM được key, không tạo được key.
 * - Key = "KTCT1-" + base64url(JSON nội dung) + "." + base64url(chữ ký). Nội dung: { v: 1, t: tên khách, m?: mã máy, h?: hạn dùng
 *   (YYYY-MM-DD, dùng được hết ngày đó), c: ngày cấp, n: số ngẫu nhiên }. Không có m = dùng trên máy nào cũng được; không có h = vĩnh viễn.
 * - Mã máy: SHA-256 của MachineGuid Windows (đổi khi cài lại Windows) rút gọn thành XXXX-XXXX-XXXX-XXXX.
 * - Key đã nhập lưu ở <thư mục dữ liệu>/ban-quyen.key; mỗi lần mở phần mềm và mỗi lần gọi API đều kiểm lại (hạn dùng tính theo đồng hồ máy).
 * - Chỉ BẮT BUỘC khi chạy bản bàn giao (portable / exe — scripts/exe/khoi-chay.js) hoặc khi đặt KETOAN_CAN_KICH_HOAT=1. Chạy `node server.js` để phát triển / kiểm thử: tắt.
 *
 * GIỚI HẠN: phần mềm chạy offline trên máy khách nên người rành kỹ thuật vẫn sửa được mã (hoặc lùi đồng hồ máy) để bỏ qua bước kiểm
 * tra. Cơ chế này chặn việc chép phần mềm / dùng chung tùy tiện, không chống được người cố tình bẻ khóa.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const TIEN_TO = 'KTCT1-';
const TEN_FILE = 'ban-quyen.key';

// Bản bàn giao: exe SEA, hoặc bản portable chạy qua app/khoi-chay.js (đặt KETOAN_BAN_DONG_GOI=1). Bản này luôn bắt kích hoạt và bỏ qua
// các biến môi trường chỉ dành cho kiểm thử (KETOAN_KHOA_CONG_KHAI, KETOAN_MA_MAY_GIA).
function laBanDongGoi() {
  if (process.env.KETOAN_BAN_DONG_GOI === '1') return true;
  try { return require('node:sea').isSea(); } catch (e) { return false; }
}

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const tuB64u = (s) => Buffer.from(s, 'base64url');

// Khóa công khai: bản đóng gói luôn dùng khóa gắn trong mã; khi phát triển / kiểm thử cho phép thay bằng KETOAN_KHOA_CONG_KHAI (PEM)
function khoaCongKhaiMacDinh() {
  if (!laBanDongGoi() && process.env.KETOAN_KHOA_CONG_KHAI) return process.env.KETOAN_KHOA_CONG_KHAI;
  return require('./banQuyenKhoa').KHOA_CONG_KHAI;
}

function dinhDangMaMay(hex) {
  return hex.slice(0, 16).toUpperCase().match(/.{4}/g).join('-');
}

function chuanMaMay(s) {
  const h = String(s || '').toUpperCase().replace(/[^0-9A-F]/g, '');
  return h.length === 16 ? h.match(/.{4}/g).join('-') : '';
}

function docMachineGuid() {
  if (process.platform === 'win32') {
    try {
      const out = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
      const m = /MachineGuid\s+REG_SZ\s+(\S+)/i.exec(out);
      if (m) return m[1];
    } catch (e) { /* không đọc được: dùng cách dự phòng */ }
  }
  for (const f of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
    try { const s = fs.readFileSync(f, 'utf8').trim(); if (s) return s; } catch (e) { /* không có */ }
  }
  return os.hostname() + '|' + os.platform() + '|' + os.arch();
}

let maMayDem = null;
function maMay() {
  if (!laBanDongGoi() && process.env.KETOAN_MA_MAY_GIA) return chuanMaMay(process.env.KETOAN_MA_MAY_GIA) || process.env.KETOAN_MA_MAY_GIA;
  if (!maMayDem) maMayDem = dinhDangMaMay(crypto.createHash('sha256').update('ke-toan-cong-trinh|' + docMachineGuid()).digest('hex'));
  return maMayDem;
}

function homNay(d) {
  d = d || new Date();
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

const NGAY = /^\d{4}-\d{2}-\d{2}$/;
function ngayHopLe(s) {
  if (!NGAY.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

/* ---------------- sinh key (công cụ người bán, kiểm thử) ---------------- */
function taoKey(tt, khoaBiMatPem) {
  const ten = String(tt.ten || '').trim();
  if (!ten) throw new Error('Thiếu tên khách hàng');
  const nd = { v: 1, t: ten.slice(0, 120) };
  if (tt.may) {
    const m = chuanMaMay(tt.may);
    if (!m) throw new Error('Mã máy không hợp lệ (dạng XXXX-XXXX-XXXX-XXXX)');
    nd.m = m;
  }
  if (tt.han) {
    if (!ngayHopLe(tt.han)) throw new Error('Hạn dùng phải có dạng YYYY-MM-DD');
    nd.h = tt.han;
  }
  nd.c = tt.ngayCap || homNay();
  nd.n = crypto.randomBytes(6).toString('hex');
  const body = Buffer.from(JSON.stringify(nd), 'utf8');
  const chuKy = crypto.sign(null, body, crypto.createPrivateKey(khoaBiMatPem));
  return TIEN_TO + b64u(body) + '.' + b64u(chuKy);
}

/* ---------------- kiểm key ---------------- */
// → { hopLe, loi?, ten?, may?, han?, ngayCap? }
function kiemKey(chuoi, opts) {
  opts = opts || {};
  const s = String(chuoi || '').replace(/\s+/g, '');
  if (!s) return { hopLe: false, loi: 'Chưa nhập key kích hoạt' };
  if (s.length > 2000 || !s.startsWith(TIEN_TO)) return { hopLe: false, loi: 'Key không đúng định dạng (key bắt đầu bằng ' + TIEN_TO + ')' };
  const phan = s.slice(TIEN_TO.length).split('.');
  if (phan.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(phan[0]) || !/^[A-Za-z0-9_-]+$/.test(phan[1])) return { hopLe: false, loi: 'Key không đúng định dạng (thiếu hoặc thừa ký tự)' };
  const body = tuB64u(phan[0]);
  const chuKy = tuB64u(phan[1]);
  let dung = false;
  try { dung = chuKy.length === 64 && crypto.verify(null, body, crypto.createPublicKey(opts.khoaCongKhai || khoaCongKhaiMacDinh()), chuKy); } catch (e) { dung = false; }
  if (!dung) return { hopLe: false, loi: 'Key không hợp lệ (sai chữ ký — key bị gõ sai, bị sửa hoặc không phải của phần mềm này)' };
  let nd;
  try { nd = JSON.parse(body.toString('utf8')); } catch (e) { return { hopLe: false, loi: 'Key không hợp lệ' }; }
  if (!nd || nd.v !== 1 || typeof nd.t !== 'string') return { hopLe: false, loi: 'Key thuộc phiên bản khác, phần mềm này không đọc được' };
  const tt = { ten: nd.t, may: nd.m || '', han: nd.h || '', ngayCap: nd.c || '' };
  const mayNay = opts.maMay || maMay();
  if (tt.may && tt.may !== mayNay) return Object.assign({ hopLe: false, loi: 'Key này cấp cho máy khác (mã máy ' + tt.may + '). Mã máy này là ' + mayNay + '.' }, tt);
  if (tt.han && tt.han < (opts.homNay || homNay())) return Object.assign({ hopLe: false, hetHan: true, loi: 'Key đã hết hạn dùng từ sau ngày ' + tt.han.split('-').reverse().join('/') + '.' }, tt);
  return Object.assign({ hopLe: true }, tt);
}

/* ---------------- trạng thái trong máy chủ ---------------- */
function createBanQuyen(opts) {
  const dir = opts.dataDir;
  const file = path.join(dir, TEN_FILE);
  const batBuoc = opts.batBuoc !== undefined ? !!opts.batBuoc : (laBanDongGoi() || process.env.KETOAN_CAN_KICH_HOAT === '1');
  let keyDaLuu = '';
  try { keyDaLuu = fs.readFileSync(file, 'utf8').trim(); } catch (e) { keyDaLuu = ''; }

  // kiểm lại mỗi lần (rẻ: một lần verify Ed25519) để hạn dùng có hiệu lực cả khi phần mềm mở qua đêm
  let dem = null;
  function ketQua() {
    const ngay = homNay();
    if (!dem || dem.ngay !== ngay || dem.key !== keyDaLuu) dem = { ngay, key: keyDaLuu, kq: keyDaLuu ? kiemKey(keyDaLuu) : { hopLe: false, loi: '' } };
    return dem.kq;
  }

  function trangThai() {
    const kq = ketQua();
    const out = { canKichHoat: batBuoc, hopLe: !!kq.hopLe, daNhapKey: !!keyDaLuu, maMay: maMay() };
    if (kq.ten) Object.assign(out, { ten: kq.ten, han: kq.han, may: kq.may, ngayCap: kq.ngayCap });
    if (!kq.hopLe && kq.loi) out.loi = kq.loi;
    if (kq.hopLe && kq.han) out.conNgay = Math.round((Date.parse(kq.han + 'T00:00:00Z') - Date.parse(homNay() + 'T00:00:00Z')) / 86400000);
    return out;
  }

  const daKichHoat = () => !batBuoc || ketQua().hopLe;

  function kichHoat(chuoi) {
    const s = String(chuoi || '').replace(/\s+/g, '');
    const kq = kiemKey(s);
    if (!kq.hopLe) return kq;
    fs.mkdirSync(dir, { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, s + '\n');
    fs.renameSync(tmp, file);
    keyDaLuu = s;
    dem = null;
    return kq;
  }

  return { trangThai, daKichHoat, kichHoat, batBuoc, file };
}

module.exports = { createBanQuyen, taoKey, kiemKey, maMay, chuanMaMay, laBanDongGoi, homNay, TIEN_TO, TEN_FILE };
