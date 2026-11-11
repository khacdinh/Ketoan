#!/usr/bin/env node
'use strict';
/*
 * CÔNG CỤ CỦA NGƯỜI BÁN — sinh key kích hoạt "Kế Toán Công Trình". KHÔNG giao file này cùng phần mềm cho khách (bản exe không chứa nó).
 *
 *   node scripts/tao-key.js --khoi-tao
 *       Tạo cặp khóa Ed25519 (chỉ làm MỘT lần). Khóa bí mật ghi ra %USERPROFILE%\.ketoan-ban-quyen\khoa-bi-mat.pem (ngoài repo,
 *       KHÔNG commit, hãy sao lưu cẩn thận: mất là không cấp được key mới cho bản đã bán). Khóa công khai ghi vào lib/banQuyenKhoa.js
 *       → build lại exe. Đổi khóa = mọi key đã cấp trước đó hết dùng được với bản exe mới.
 *
 *   node scripts/tao-key.js --ten "Công ty ABC" [--may XXXX-XXXX-XXXX-XXXX] [--han 2027-12-31]
 *       In ra key. --may: chỉ dùng trên máy có mã đó (khách đọc mã máy ở màn hình kích hoạt); bỏ trống = máy nào cũng được.
 *       --han: dùng được hết ngày này; bỏ trống = vĩnh viễn. Mỗi key cấp ra được ghi thêm vào so-key-da-cap.csv cạnh khóa bí mật.
 *
 *   node scripts/tao-key.js --kiem <key> [--may <mã máy>]       Đọc và kiểm một key (dùng khóa công khai trong lib/banQuyenKhoa.js).
 *
 * Tùy chọn chung: --khoa <file .pem> (hoặc biến KETOAN_KHOA_BI_MAT) để dùng khóa bí mật ở chỗ khác.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const BQ = require('../lib/banQuyen');

const ROOT = path.join(__dirname, '..');
const FILE_KHOA_CONG_KHAI = path.join(ROOT, 'lib', 'banQuyenKhoa.js');

function thamSo(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) o[k] = true; else { o[k] = v; i++; }
  }
  return o;
}

function fileKhoaBiMat(o) {
  return path.resolve(o.khoa || process.env.KETOAN_KHOA_BI_MAT || path.join(os.homedir(), '.ketoan-ban-quyen', 'khoa-bi-mat.pem'));
}

function ghiKhoaCongKhai(pem, file) {
  const src = "'use strict';\n" +
    '// Khóa CÔNG KHAI kiểm key kích hoạt (sinh bởi: node scripts/tao-key.js --khoi-tao). Khóa bí mật tương ứng KHÔNG nằm trong repo.\n' +
    'module.exports.KHOA_CONG_KHAI = ' + JSON.stringify(pem.trim() + '\n') + ';\n';
  fs.writeFileSync(file, src);
}

function main() {
  const o = thamSo(process.argv.slice(2));
  const fBiMat = fileKhoaBiMat(o);

  if (o['khoi-tao']) {
    if (fs.existsSync(fBiMat)) throw new Error('Đã có khóa bí mật tại ' + fBiMat + ' — không tạo đè (mọi key đã cấp sẽ hỏng). Muốn tạo mới thật thì tự xóa / đổi tên file đó trước.');
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    fs.mkdirSync(path.dirname(fBiMat), { recursive: true });
    fs.writeFileSync(fBiMat, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
    const pub = publicKey.export({ type: 'spki', format: 'pem' });
    const dich = o['ghi-khoa-cong-khai'] && o['ghi-khoa-cong-khai'] !== true ? path.resolve(o['ghi-khoa-cong-khai']) : FILE_KHOA_CONG_KHAI;
    ghiKhoaCongKhai(pub, dich);
    console.log('Đã tạo khóa bí mật: ' + fBiMat);
    console.log('  → SAO LƯU file này ở nơi an toàn (USB, két). KHÔNG đưa vào git, KHÔNG gửi cho khách.');
    console.log('Đã ghi khóa công khai vào: ' + dich + ' — build lại exe (npm run build:exe).');
    return;
  }

  if (o.kiem) {
    // không ghi --may: kiểm như trên chính máy ghi trong key (chỉ kiểm chữ ký và hạn dùng)
    let kq = BQ.kiemKey(o.kiem, { maMay: o.may ? BQ.chuanMaMay(o.may) : '-' });
    if (!o.may && kq.may && !kq.hopLe && !kq.hetHan) kq = BQ.kiemKey(o.kiem, { maMay: kq.may });
    console.log(JSON.stringify(kq, null, 2));
    process.exitCode = kq.hopLe ? 0 : 1;
    return;
  }

  if (!o.ten || o.ten === true) {
    console.log('Cách dùng:\n  node scripts/tao-key.js --khoi-tao\n  node scripts/tao-key.js --ten "Tên khách" [--may XXXX-XXXX-XXXX-XXXX] [--han YYYY-MM-DD]\n  node scripts/tao-key.js --kiem <key> [--may <mã máy>]');
    process.exitCode = 2;
    return;
  }
  if (!fs.existsSync(fBiMat)) throw new Error('Không thấy khóa bí mật ' + fBiMat + '. Chạy --khoi-tao (lần đầu) hoặc chỉ đường bằng --khoa <file>.');
  const pem = fs.readFileSync(fBiMat, 'utf8');
  const key = BQ.taoKey({ ten: o.ten, may: o.may === true ? '' : o.may, han: o.han === true ? '' : o.han }, pem);
  // tự kiểm lại bằng khóa công khai suy ra từ khóa bí mật (bắt lỗi dùng nhầm khóa)
  const pub = crypto.createPublicKey(crypto.createPrivateKey(pem)).export({ type: 'spki', format: 'pem' });
  const kq = BQ.kiemKey(key, { khoaCongKhai: pub, maMay: o.may ? BQ.chuanMaMay(o.may) : 'X', homNay: '0000-00-00' });
  if (!kq.hopLe) throw new Error('Key vừa tạo không tự kiểm được: ' + kq.loi);
  let canhBao = '';
  try {
    const trongApp = require(FILE_KHOA_CONG_KHAI).KHOA_CONG_KHAI;
    if (crypto.createPublicKey(trongApp).export({ type: 'spki', format: 'der' }).toString('hex') !== crypto.createPublicKey(pub).export({ type: 'spki', format: 'der' }).toString('hex')) {
      canhBao = 'CẢNH BÁO: khóa bí mật này KHÔNG khớp khóa công khai trong lib/banQuyenKhoa.js — bản exe build từ repo này sẽ không nhận key.';
    }
  } catch (e) { /* không có file khóa công khai */ }
  const so = path.join(path.dirname(fBiMat), 'so-key-da-cap.csv');
  const csv = (s) => '"' + String(s || '').replace(/"/g, '""') + '"';
  if (!fs.existsSync(so)) fs.writeFileSync(so, '﻿Ngày cấp,Tên khách,Mã máy,Hạn dùng,Key\n');
  fs.appendFileSync(so, [kq.ngayCap, kq.ten, kq.may, kq.han, key].map(csv).join(',') + '\n');
  console.log(key);
  console.error('Khách: ' + kq.ten + ' | Máy: ' + (kq.may || 'mọi máy') + ' | Hạn: ' + (kq.han || 'vĩnh viễn') + ' | đã ghi vào ' + so);
  if (canhBao) console.error(canhBao);
}

try { main(); } catch (e) { console.error('Lỗi: ' + e.message); process.exitCode = 1; }
