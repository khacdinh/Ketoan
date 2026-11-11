'use strict';
/* V. Bàn giao cho khách: key kích hoạt (lib/banQuyen.js, scripts/tao-key.js), dữ liệu sạch (scripts/tao-du-lieu-sach.js),
 * khởi động bản bàn giao (scripts/exe/khoi-chay.js). Dùng cặp khóa Ed25519 sinh riêng cho kiểm thử — không đụng khóa thật của người bán. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { ROOT, tmpDir, startServer, readStored } = require('./helpers');
const BQ = require('../lib/banQuyen');
const { lamSach } = require('../scripts/tao-du-lieu-sach');

const cap = crypto.generateKeyPairSync('ed25519');
const PRIV = cap.privateKey.export({ type: 'pkcs8', format: 'pem' });
const PUB = cap.publicKey.export({ type: 'spki', format: 'pem' });
const khac = crypto.generateKeyPairSync('ed25519');
const PRIV_KHAC = khac.privateKey.export({ type: 'pkcs8', format: 'pem' });
const MAY = 'AAAA-BBBB-CCCC-DDDD';
const kiem = (k, o) => BQ.kiemKey(k, Object.assign({ khoaCongKhai: PUB, maMay: MAY, homNay: '2026-11-11' }, o || {}));

test('V1 key: hợp lệ, gắn máy, hạn dùng, bị sửa, sai khóa, sai định dạng', () => {
  const k = BQ.taoKey({ ten: 'Công ty ABC' }, PRIV);
  assert.match(k, /^KTCT1-[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  const r = kiem(k);
  assert.equal(r.hopLe, true);
  assert.equal(r.ten, 'Công ty ABC');
  assert.equal(r.may, '');
  assert.equal(r.han, '');
  // dán có xuống dòng / khoảng trắng vẫn nhận
  assert.equal(kiem(k.slice(0, 30) + '\n  ' + k.slice(30)).hopLe, true);

  const km = BQ.taoKey({ ten: 'X', may: 'aaaabbbbccccdddd' }, PRIV);
  assert.equal(kiem(km).hopLe, true, 'mã máy viết thường, không gạch vẫn chuẩn hóa');
  const sai = kiem(km, { maMay: '1111-2222-3333-4444' });
  assert.equal(sai.hopLe, false);
  assert.match(sai.loi, /máy khác/);

  const kh = BQ.taoKey({ ten: 'X', han: '2026-11-11' }, PRIV);
  assert.equal(kiem(kh).hopLe, true, 'dùng được hết ngày hết hạn');
  const het = kiem(kh, { homNay: '2026-11-12' });
  assert.equal(het.hopLe, false);
  assert.equal(het.hetHan, true);

  // sửa nội dung (đổi tên khách) mà giữ chữ ký → hỏng
  const [dau, chuKy] = k.slice(6).split('.');
  const nd = JSON.parse(Buffer.from(dau, 'base64url').toString());
  nd.t = 'Kẻ gian';
  const gia = 'KTCT1-' + Buffer.from(JSON.stringify(nd)).toString('base64url') + '.' + chuKy;
  assert.match(kiem(gia).loi, /sai chữ ký/);
  // ký bằng khóa khác
  assert.match(kiem(BQ.taoKey({ ten: 'X' }, PRIV_KHAC)).loi, /sai chữ ký/);
  // định dạng
  assert.match(kiem('').loi, /Chưa nhập/);
  assert.match(kiem('abc').loi, /định dạng/);
  assert.match(kiem('KTCT1-abc').loi, /định dạng/);
  assert.match(kiem('KTCT1-a.b.c').loi, /định dạng/);
  // tham số sinh key sai
  assert.throws(() => BQ.taoKey({ ten: '' }, PRIV), /tên khách/);
  assert.throws(() => BQ.taoKey({ ten: 'X', may: '123' }, PRIV), /Mã máy/);
  assert.throws(() => BQ.taoKey({ ten: 'X', han: '2026-02-30' }, PRIV), /Hạn dùng/);
});

test('V2 chạy bằng node server.js (phát triển): không bắt kích hoạt', async () => {
  const srv = await startServer({});
  try {
    const t = (await srv.call('GET', '/api/ban-quyen')).json;
    assert.equal(t.canKichHoat, false);
    assert.equal((await srv.call('GET', '/api/db')).status, 200);
  } finally { await srv.stop(); }
});

test('V3 bắt kích hoạt: chặn API (402), nhập key, lưu qua lần khởi động sau, đổi máy thì chặn lại', async () => {
  const env = { KETOAN_CAN_KICH_HOAT: '1', KETOAN_KHOA_CONG_KHAI: PUB, KETOAN_MA_MAY_GIA: MAY };
  let srv = await startServer({ env });
  const dir = srv.dataDir;
  try {
    assert.equal((await srv.call('GET', '/api/ping')).status, 200);
    const chan = await srv.call('GET', '/api/db');
    assert.equal(chan.status, 402);
    assert.equal(chan.json.code, 'CHUA_KICH_HOAT');
    assert.equal((await srv.call('POST', '/api/entries', { ngay: '2026-11-11', thu: 1000, noiDung: 'x' })).status, 402);
    const tt = (await srv.call('GET', '/api/ban-quyen')).json;
    assert.deepEqual([tt.canKichHoat, tt.hopLe, tt.maMay], [true, false, MAY]);

    const r1 = await srv.call('POST', '/api/ban-quyen/kich-hoat', { key: BQ.taoKey({ ten: 'X', may: '1111-2222-3333-4444' }, PRIV) });
    assert.equal(r1.status, 400);
    assert.match(r1.json.error, /máy khác/);
    const r2 = await srv.call('POST', '/api/ban-quyen/kich-hoat', { key: BQ.taoKey({ ten: 'X', han: '2020-01-01' }, PRIV) });
    assert.match(r2.json.error, /hết hạn/);
    assert.equal(fs.existsSync(path.join(dir, 'ban-quyen.key')), false, 'key sai không được lưu');

    const ok = await srv.call('POST', '/api/ban-quyen/kich-hoat', { key: BQ.taoKey({ ten: 'Công ty ABC', may: MAY, han: '2099-12-31' }, PRIV) });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.hopLe, true);
    assert.equal(ok.json.ten, 'Công ty ABC');
    assert.equal((await srv.call('GET', '/api/db')).status, 200);
  } finally { await srv.stop(); }

  srv = await startServer({ data: dir, env });
  try {
    assert.equal((await srv.call('GET', '/api/db')).status, 200, 'đã kích hoạt: mở lại vẫn dùng được');
  } finally { await srv.stop(); }

  // chép thư mục dữ liệu sang máy khác: key gắn máy không còn hợp lệ
  srv = await startServer({ data: dir, env: Object.assign({}, env, { KETOAN_MA_MAY_GIA: '9999-9999-9999-9999' }) });
  try {
    assert.equal((await srv.call('GET', '/api/db')).status, 402);
    const tt = (await srv.call('GET', '/api/ban-quyen')).json;
    assert.equal(tt.hopLe, false);
    assert.equal(tt.daNhapKey, true);
    assert.match(tt.loi, /máy khác/);
  } finally { await srv.stop(); }
});

test('V4 bản bàn giao (KETOAN_BAN_DONG_GOI=1) bỏ qua khóa công khai / mã máy giả lập qua biến môi trường', async () => {
  const srv = await startServer({ env: { KETOAN_BAN_DONG_GOI: '1', KETOAN_KHOA_CONG_KHAI: PUB, KETOAN_MA_MAY_GIA: MAY } });
  try {
    const tt = (await srv.call('GET', '/api/ban-quyen')).json;
    assert.equal(tt.canKichHoat, true);
    assert.notEqual(tt.maMay, MAY);
    const r = await srv.call('POST', '/api/ban-quyen/kich-hoat', { key: BQ.taoKey({ ten: 'X' }, PRIV) });
    assert.equal(r.status, 400, 'key ký bằng khóa tự tạo không qua được khóa công khai gắn trong mã');
    assert.equal((await srv.call('GET', '/api/db')).status, 402);
  } finally { await srv.stop(); }
});

test('V5 công cụ người bán scripts/tao-key.js', () => {
  const dir = tmpDir();
  const fKhoa = path.join(dir, 'khoa.pem');
  const fPub = path.join(dir, 'pub.js');
  const chay = (args) => spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'tao-key.js')].concat(args), { encoding: 'utf8' });
  let r = chay(['--khoi-tao', '--khoa', fKhoa, '--ghi-khoa-cong-khai', fPub]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(fKhoa));
  const pub = require(fPub).KHOA_CONG_KHAI;
  r = chay(['--khoi-tao', '--khoa', fKhoa, '--ghi-khoa-cong-khai', fPub]);
  assert.notEqual(r.status, 0, 'không tạo đè khóa bí mật');
  r = chay(['--ten', 'Công ty XYZ', '--may', MAY, '--han', '2030-01-31', '--khoa', fKhoa]);
  assert.equal(r.status, 0, r.stderr);
  const key = r.stdout.trim();
  const kq = BQ.kiemKey(key, { khoaCongKhai: pub, maMay: MAY, homNay: '2026-11-11' });
  assert.deepEqual([kq.hopLe, kq.ten, kq.may, kq.han], [true, 'Công ty XYZ', MAY, '2030-01-31']);
  const so = fs.readFileSync(path.join(dir, 'so-key-da-cap.csv'), 'utf8');
  assert.ok(so.includes(key), 'key được ghi vào sổ key đã cấp');
  assert.ok(!fs.readFileSync(path.join(ROOT, 'lib', 'banQuyenKhoa.js'), 'utf8').includes('PRIVATE'), 'repo không chứa khóa bí mật');
});

function nguonMau() {
  return {
    settings: { tenDonVi: 'CTY MẪU', danhSo: { chi: { tienTo: 'PC', doDai: 3, hauTo: '/MM', soTiep: 57, ky: '2026-10' } } },
    projects: [{ id: 1, ma: 'CT1', ten: 'Công trình 1' }],
    suppliers: [{ id: 2, ma: 'NCC1', ten: 'NCC 1', nguoiTao: '7' }],
    houses: [{ id: 3, ma: 'N1', ten: 'Nhà 1', maCT: 'CT1' }],
    costGroups: [{ id: 4, ma: 'G1', ten: 'Vật liệu' }],
    costItems: [{ id: 5, ma: 'HM1', ten: 'Xi măng', maNhom: 'G1', loaiCP: 'Vật tư' }, { id: 6, ma: 'HM9', ten: 'Cũ', maNhom: 'G1', gopVao: 'HM1' }],
    materials: [{ id: 7, ma: 'VT1', ten: 'Xi măng PCB40', dvt: 'bao', maHM: 'HM1', nguoiTao: '7', nguoiSua: '8' }],
    entries: [{ id: 8, ngay: '2026-10-01', thu: 1000 }], costs: [{ id: 9, ngay: '2026-10-01', thanhTien: 5 }],
    soDuDauKy: [{ id: 10 }], extPayments: [{ id: 11 }], cashCounts: [{ id: 12 }], locks: [{ thang: '2026-09' }], trash: [{ id: 13, records: [] }],
    attachments: [{ id: 14 }], aliases: [{ id: 15 }], mergeLog: [{ id: 16 }], vouchers: { PC001: {} }, ignoredWarnings: { a: {} }
  };
}

test('V6 dữ liệu sạch: giữ danh mục chọn, bỏ giao dịch, đặt lại bộ đếm số chứng từ', () => {
  const { db, bo } = lamSach(nguonMau(), ['cai-dat']);
  assert.deepEqual(db.materials.map((x) => x.ma), ['VT1']);
  assert.deepEqual(db.costItems.map((x) => x.ma), ['HM1'], 'bỏ mã đã gộp');
  assert.equal(db.costItems[0].loaiCP, 'Vật tư');
  assert.equal(db.materials[0].nguoiTao, undefined);
  assert.deepEqual([db.projects.length, db.suppliers.length, db.houses.length], [0, 0, 0]);
  ['entries', 'costs', 'soDuDauKy', 'extPayments', 'cashCounts', 'locks', 'trash', 'attachments', 'aliases', 'mergeLog'].forEach((k) => assert.equal(db[k].length, 0, k));
  assert.deepEqual(db.vouchers, {});
  assert.equal(db.settings.tenDonVi, 'CTY MẪU');
  assert.deepEqual(db.settings.danhSo.chi, { tienTo: 'PC', doDai: 3, hauTo: '/MM' });
  assert.equal(bo.entries, 1);
  assert.ok(db.nextId > 7);

  const nha = lamSach(nguonMau(), ['nha']).db;
  assert.equal(nha.houses.length, 1);
  assert.equal(nha.projects.length, 1, 'giữ nhà/khu kéo theo công trình');
  assert.notEqual(nha.settings.tenDonVi, 'CTY MẪU', 'không giữ cài đặt thì dùng mặc định');
  const ncc = lamSach(nguonMau(), ['ncc']).db;
  assert.equal(ncc.suppliers.length, 1);
});

test('V7 dữ liệu sạch qua dòng lệnh: chỉ đọc nguồn, thư mục đích mới, phần mềm mở được', async () => {
  const nguon = tmpDir();
  fs.writeFileSync(path.join(nguon, 'ketoan.json'), JSON.stringify(Object.assign(nguonMau(), { schema: 3, nextId: 20 })));
  // cho phần mềm chuyển JSON → SQLite như dữ liệu thật
  let srv = await startServer({ data: nguon });
  await srv.stop();
  const truoc = fs.readFileSync(path.join(nguon, 'ketoan.db'));
  const dich = path.join(tmpDir(), 'DuLieu');
  const chay = (args) => spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'tao-du-lieu-sach.js')].concat(args), { encoding: 'utf8' });
  let r = chay(['--nguon', nguon, '--dich', dich, '--giu', 'cai-dat,ncc']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.readFileSync(path.join(nguon, 'ketoan.db')).equals(truoc), 'nguồn không bị sửa');
  assert.deepEqual(fs.readdirSync(dich), ['ketoan.db']);
  const d = readStored(dich);
  assert.deepEqual([d.materials.length, d.costItems.length, d.suppliers.length, d.projects.length, d.entries.length, d.costs.length], [1, 1, 1, 0, 0, 0]);
  // từ chối: đích đã có dữ liệu, đích là data/ của repo, tham số --giu lạ
  assert.notEqual(chay(['--nguon', nguon, '--dich', dich]).status, 0);
  assert.notEqual(chay(['--nguon', nguon, '--dich', path.join(ROOT, 'data')]).status, 0);
  assert.notEqual(chay(['--nguon', nguon, '--dich', path.join(tmpDir(), 'x'), '--giu', 'tat-ca']).status, 0);
  // phần mềm mở được bộ dữ liệu sạch
  srv = await startServer({ data: dich });
  try {
    const db = await srv.db();
    assert.equal(db.materials[0].ma, 'VT1');
    assert.equal(db.settings.tenDonVi, 'CTY MẪU');
    await srv.ok('POST', '/api/entries', { ngay: '2026-11-11', thu: 1000, noiDung: 'Thu đầu tiên' });
  } finally { await srv.stop(); }
});

test('V8 khởi động bản bàn giao (app/khoi-chay.js): dữ liệu ở DuLieu cạnh app, luôn bắt kích hoạt', () => {
  const goc = tmpDir();
  const app = path.join(goc, 'app');
  fs.mkdirSync(app);
  fs.copyFileSync(path.join(ROOT, 'scripts', 'exe', 'khoi-chay.js'), path.join(app, 'khoi-chay.js'));
  fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(app, 'package.json'));
  fs.cpSync(path.join(ROOT, 'lib'), path.join(app, 'lib'), { recursive: true });
  const env = Object.assign({}, process.env, { KETOAN_MA_MAY_GIA: MAY });
  delete env.KETOAN_DATA;
  const r = spawnSync(process.execPath, [path.join(app, 'khoi-chay.js'), '--ma-may'], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout.trim(), /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/);
  assert.notEqual(r.stdout.trim(), MAY, 'bản bàn giao không nhận mã máy giả lập');
  const v = spawnSync(process.execPath, [path.join(app, 'khoi-chay.js'), '--phien-ban'], { encoding: 'utf8', env });
  assert.match(v.stdout, new RegExp('^' + require('../package.json').version.replace(/\./g, '\\.')));
});

test('V9 đổi logo đơn vị: nhận PNG/JPG/WEBP, từ chối file khác, quay về mặc định, xem được khi chưa kích hoạt', async () => {
  const macDinh = fs.readFileSync(path.join(ROOT, 'public', 'img', 'logo-dien-thuy-hinh.png'));
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.from('anh-thu')]);
  let srv = await startServer({});
  const dir = srv.dataDir;
  try {
    let r = await srv.call('GET', '/api/logo');
    assert.equal(r.status, 200);
    assert.ok(r.body.equals(macDinh), 'chưa đổi: logo mặc định');
    r = await srv.call('PUT', '/api/logo', Buffer.from('<svg onload="alert(1)"></svg>'));
    assert.equal(r.status, 400, 'không nhận SVG / file lạ');
    r = await srv.call('PUT', '/api/logo', Buffer.alloc(3 * 1024 * 1024, 0x89));
    assert.equal(r.status, 413);
    const j = await srv.ok('PUT', '/api/logo', png);
    assert.equal(j.db.settings.logoRieng, true);
    const v = j.db.settings.logoV;
    r = await srv.call('GET', '/api/logo?v=' + v);
    assert.ok(r.body.equals(png));
    assert.equal(r.headers['content-type'], 'image/png');
    assert.match(r.headers['cache-control'], /max-age/);
    assert.ok(fs.existsSync(path.join(dir, 'logo', 'logo.png')));
    // lưu Thông tin đơn vị không làm mất logo
    await srv.ok('PUT', '/api/settings', { tenDonVi: 'CTY KHÁCH' });
    assert.equal((await srv.db()).settings.logoV, v);
    const d = await srv.ok('DELETE', '/api/logo');
    assert.equal(d.db.settings.logoRieng, false);
    assert.ok(d.db.settings.logoV > v);
    assert.ok((await srv.call('GET', '/api/logo')).body.equals(macDinh));
    await srv.ok('PUT', '/api/logo', png);
  } finally { await srv.stop(); }
  // chưa kích hoạt: vẫn tải được logo (màn hình kích hoạt dùng), nhưng không đổi được
  srv = await startServer({ data: dir, env: { KETOAN_CAN_KICH_HOAT: '1', KETOAN_KHOA_CONG_KHAI: PUB, KETOAN_MA_MAY_GIA: MAY } });
  try {
    const r = await srv.call('GET', '/api/logo');
    assert.equal(r.status, 200);
    assert.ok(r.body.equals(png));
    assert.equal((await srv.call('DELETE', '/api/logo')).status, 402);
  } finally { await srv.stop(); }
});
