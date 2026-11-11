#!/usr/bin/env node
'use strict';
/*
 * TẠO BỘ DỮ LIỆU SẠCH để bàn giao phần mềm: chỉ giữ danh mục, bỏ mọi giao dịch.
 *
 *   node scripts/tao-du-lieu-sach.js --nguon <thư mục dữ liệu hoặc file .db> --dich <thư mục MỚI> [--giu cai-dat,nha,ct,ncc]
 *
 * Luôn giữ: vật tư, hạng mục, nhóm chi phí (bỏ các mã đã gộp vào mã khác).
 * --giu (mặc định "cai-dat"): cai-dat = thông tin đơn vị, đánh số chứng từ (bộ đếm số tiếp theo được đặt lại), ngưỡng cảnh báo;
 *       nha = nhà / khu (kéo theo công trình); ct = công trình; ncc = nhà cung cấp. "--giu khong" = không giữ thêm gì.
 * Bỏ: sổ thu chi, phiếu in, chi phí, số dư đầu kỳ NCC, trả ngoài quỹ, kiểm quỹ, khóa sổ, thùng rác, đính kèm, bí danh / lịch sử gộp mã,
 *     cảnh báo đã bỏ qua, tài khoản đăng nhập. Thư mục đích chỉ có ketoan.db (không có sao lưu, nhật ký, chứng từ, key kích hoạt).
 *
 * Chỉ ĐỌC nguồn (mở chế độ chỉ đọc), không bao giờ sửa. Thư mục đích không được có sẵn dữ liệu và không được là data/ của repo.
 */
const fs = require('fs');
const path = require('path');
const { SqliteDb, readDbFile } = require('../lib/db');
const { emptyDb } = require('../lib/store');

const ROOT = path.join(__dirname, '..');
const GIU_HOP_LE = ['cai-dat', 'nha', 'ct', 'ncc'];
const BO_TRUONG = ['nguoiTao', 'nguoiSua', 'gopVao'];

function thamSo(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) o[argv[i].slice(2)] = true; else { o[argv[i].slice(2)] = v; i++; }
  }
  return o;
}

function docNguon(nguon) {
  const st = fs.statSync(nguon);
  if (st.isDirectory()) {
    const db = path.join(nguon, 'ketoan.db');
    if (fs.existsSync(db)) return readDbFile(db);
    const js = path.join(nguon, 'ketoan.json');
    if (fs.existsSync(js)) return JSON.parse(fs.readFileSync(js, 'utf8').replace(/^﻿/, ''));
    throw new Error('Thư mục ' + nguon + ' không có ketoan.db / ketoan.json');
  }
  if (/\.json$/i.test(nguon)) return JSON.parse(fs.readFileSync(nguon, 'utf8').replace(/^﻿/, ''));
  return readDbFile(nguon);
}

// Bản ghi danh mục còn hiệu lực (không phải mã đã gộp), bỏ dấu người tạo / sửa (tài khoản đăng nhập không đi theo dữ liệu sạch)
function sach(list) {
  return (list || []).filter((r) => r && !r.gopVao).map((r) => {
    const o = Object.assign({}, r);
    BO_TRUONG.forEach((k) => delete o[k]);
    return o;
  });
}

function caiDatSach(s) {
  const out = JSON.parse(JSON.stringify(s || {}));
  delete out.logoV; delete out.logoRieng; // file logo không chép sang dữ liệu sạch → dùng logo mặc định
  if (out.danhSo && typeof out.danhSo === 'object') {
    Object.keys(out.danhSo).forEach((k) => { const d = out.danhSo[k]; if (d && typeof d === 'object') { delete d.soTiep; delete d.ky; } });
  }
  return out;
}

// → { db, giu, bo } — hàm thuần (dùng trong kiểm thử)
function lamSach(goc, giu) {
  giu = new Set(giu);
  if (giu.has('nha')) giu.add('ct');
  const db = emptyDb();
  if (giu.has('cai-dat')) db.settings = Object.assign(db.settings, caiDatSach(goc.settings));
  db.costGroups = sach(goc.costGroups);
  db.costItems = sach(goc.costItems);
  db.materials = sach(goc.materials);
  if (giu.has('nha')) db.houses = sach(goc.houses);
  if (giu.has('ct')) db.projects = sach(goc.projects);
  if (giu.has('ncc')) db.suppliers = sach(goc.suppliers);
  let max = 0;
  ['projects', 'suppliers', 'costGroups', 'costItems', 'materials', 'houses'].forEach((k) => db[k].forEach((r) => { if (Number(r.id) > max) max = Number(r.id); }));
  db.nextId = max + 1;
  db.updatedAt = new Date().toISOString();
  const dem = (k) => (Array.isArray(goc[k]) ? goc[k].length : Object.keys(goc[k] || {}).length);
  const bo = {};
  ['entries', 'costs', 'soDuDauKy', 'extPayments', 'cashCounts', 'locks', 'trash', 'attachments', 'vouchers', 'aliases', 'mergeLog', 'ignoredWarnings', 'ignoredDupes']
    .concat(giu.has('ct') ? [] : ['projects']).concat(giu.has('ncc') ? [] : ['suppliers']).concat(giu.has('nha') ? [] : ['houses'])
    .forEach((k) => { const n = dem(k); if (n) bo[k] = n; });
  return { db, giu: Array.from(giu), bo };
}

function ghiFile(db, dich) {
  const file = path.join(dich, 'ketoan.db');
  const tmp = file + '.dang-tao';
  try { fs.unlinkSync(tmp); } catch (e) { /* không có */ }
  const d = new SqliteDb(tmp, { create: true });
  try {
    d.createSchema();
    d.tx(() => d.writeDiff(db, null));
  } finally { d.close(); }
  fs.renameSync(tmp, file);
  return file;
}

function main() {
  const o = thamSo(process.argv.slice(2));
  if (!o.nguon || !o.dich || o.nguon === true || o.dich === true) {
    console.log('Cách dùng: node scripts/tao-du-lieu-sach.js --nguon <thư mục dữ liệu | file .db> --dich <thư mục mới> [--giu cai-dat,nha,ct,ncc | khong]');
    process.exitCode = 2;
    return;
  }
  const nguon = path.resolve(o.nguon);
  const dich = path.resolve(o.dich);
  const giu = o.giu === undefined || o.giu === true ? ['cai-dat'] : o.giu === 'khong' ? [] : String(o.giu).split(',').map((s) => s.trim()).filter(Boolean);
  const sai = giu.filter((g) => !GIU_HOP_LE.includes(g));
  if (sai.length) throw new Error('--giu không hiểu: ' + sai.join(', ') + ' (dùng: ' + GIU_HOP_LE.join(', ') + ', hoặc khong)');
  if (dich === path.join(ROOT, 'data') || dich === nguon || dich === path.dirname(nguon) && !fs.statSync(nguon).isDirectory()) {
    throw new Error('Thư mục đích phải là thư mục MỚI, khác thư mục dữ liệu nguồn và khác data/ của phần mềm.');
  }
  if (fs.existsSync(dich) && fs.readdirSync(dich).length) throw new Error('Thư mục đích ' + dich + ' đã có file — hãy chọn thư mục mới hoặc trống.');

  const goc = docNguon(nguon);
  const { db, giu: giuThat, bo } = lamSach(goc, giu);
  fs.mkdirSync(dich, { recursive: true });
  const file = ghiFile(db, dich);
  // kiểm lại file vừa ghi
  const lai = readDbFile(file);
  ['costGroups', 'costItems', 'materials', 'houses', 'projects', 'suppliers', 'entries', 'costs'].forEach((k) => {
    if ((lai[k] || []).length !== (db[k] || []).length) throw new Error('Kiểm lại thất bại ở ' + k);
  });
  console.log('Đã tạo dữ liệu sạch: ' + file);
  console.log('  Giữ: ' + db.costGroups.length + ' nhóm chi phí, ' + db.costItems.length + ' hạng mục, ' + db.materials.length + ' vật tư' +
    (giuThat.includes('nha') ? ', ' + db.houses.length + ' nhà/khu' : '') + (giuThat.includes('ct') ? ', ' + db.projects.length + ' công trình' : '') +
    (giuThat.includes('ncc') ? ', ' + db.suppliers.length + ' nhà cung cấp' : '') + (giuThat.includes('cai-dat') ? ', cài đặt' : ''));
  console.log('  Bỏ: ' + (Object.keys(bo).map((k) => bo[k] + ' ' + k).join(', ') || '(nguồn không có giao dịch)'));
}

if (require.main === module) {
  try { main(); } catch (e) { console.error('Lỗi: ' + e.message); process.exitCode = 1; }
}

module.exports = { lamSach, ghiFile, docNguon };
