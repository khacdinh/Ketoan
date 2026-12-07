'use strict';
/* Cảnh báo khi nhập (pop-up xác nhận): phiếu nhập chi phí và phiếu chi trả NCC.
 * Kiểm tra dùng chung (public/js/shared.js: KT.kiemTraChiPhi, KT.kiemTraThuChi) cho giao diện, API (lib/canhBaoNhap.js),
 * nhập Excel (danh sách cảnh báo sau khi nhập) và Kiểm soát › Cần xử lý (không báo lại dòng đã xác nhận cùng loại).
 * Lược đồ 9: cột xacNhan (costs, entries), materials.nguongLechGia. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { KT, startServer, readStored } = require('./helpers');
const { SKIP, openPage, settle } = require('./ui-helpers');

function seed() {
  let id = 1;
  const db = {
    schema: 3, settings: {}, vouchers: {}, trash: [], locks: [], attachments: [], cashCounts: [], ignoredWarnings: {},
    projects: ['CT1', 'CT2'].map((ma) => ({ id: id++, ma, ten: 'Công trình ' + ma, nganSach: 0, trangThai: 'Đang thực hiện', ghiChu: '' })),
    suppliers: [{ id: id++, ma: 'A', ten: 'NCC Đá A', loai: '', sdt: '', diaChi: '', ghiChu: '' }, { id: id++, ma: 'B', ten: 'NCC B', loai: '', sdt: '', diaChi: '', ghiChu: '' }],
    costGroups: [{ id: id++, ma: 'G1', ten: 'Vật liệu', ghiChu: '' }],
    costItems: [{ id: id++, ma: 'HM1', ten: 'Vật liệu thô', maNhom: 'G1', ghiChu: '' }],
    materials: [{ id: id++, ma: 'DA12', ten: 'ĐÁ 1*2', dvt: 'm³', maHM: 'HM1', loaiCP: '', ghiChu: '' },
      { id: id++, ma: 'XM', ten: 'Xi măng', dvt: 'bao', maHM: 'HM1', loaiCP: '', ghiChu: '' },
      { id: id++, ma: 'XX-CHUAXACDINH', ten: 'Chưa xác định', dvt: '', maHM: 'HM1', loaiCP: '', ghiChu: '' }],
    houses: [], costs: [], entries: []
  };
  const cost = (o) => db.costs.push(Object.assign({ id: id++, seq: db.costs.length + 1, phieuId: 900 + db.costs.length, ngay: '2026-03-0' + (db.costs.length + 1), maCT: 'CT1', maNha: '', maHM: 'HM1',
    loaiCP: 'Vật tư', maVT: 'DA12', dienGiai: '', maNCC: 'A', soPhieu: '', ghiChu: '' }, o));
  // lịch sử đá 1*2 của NCC A ở CT1: 2, 3, 4 m³ × 700.000 đ  → A còn nợ ở CT1: 6.300.000 đ
  [2, 3, 4].forEach((sl) => cost({ soLuong: sl, donGia: 700000, thanhTien: sl * 700000 }));
  cost({ maVT: 'XM', soLuong: 10, donGia: 90000, thanhTien: 900000, maNCC: 'B', maCT: 'CT2' });
  db.entries.push({ id: id++, seq: 1, ngay: '2026-03-01', soPhieu: 'PT001/03', maDuAn: '', maNCC: '', noiDung: 'Nộp quỹ', thu: 50000000, chi: 0, nguoiNhan: '', ghiChu: '' });
  db.nextId = id + 5;
  return db;
}
const daSai = { ngay: '2026-04-02', maCT: 'CT1', maNCC: 'A', maVT: 'DA12', soLuong: 1000, donGia: 7500, thanhTien: 7500000 };

/* ---------------- hàm kiểm tra dùng chung ---------------- */

test('CB1 đá 1*2 nhập 1.000 m³ × 7.500 đ (thay vì 10 m³ × 750.000 đ): cảnh báo đơn giá lệch giá thường (trung vị cùng NCC) và số lượng bất thường, có số so sánh cụ thể', () => {
  const kq = KT.kiemTraChiPhi(seed(), [daSai]);
  assert.deepEqual(kq.loi, []);
  assert.deepEqual(kq.canhBao.map((w) => w.loai), ['gia', 'soluong']);
  const [g, s] = kq.canhBao;
  assert.equal(g.msg, 'ĐÁ 1*2: đơn giá 7.500 đ, giá thường 700.000 đ (thấp hơn 99%; trung vị 3 lần mua của NCC này, ngưỡng 30%).');
  assert.equal(g.cot, 'donGia');
  assert.match(s.msg, /^ĐÁ 1\*2: số lượng 1\.000 m³, thường 2 đến 4 m³ \(gấp 333 lần/);
  assert.equal(s.cot, 'soLuong');
  // dòng đúng: không cảnh báo
  assert.deepEqual(KT.kiemTraChiPhi(seed(), [Object.assign({}, daSai, { soLuong: 10, donGia: 750000, thanhTien: 7500000 })]).canhBao, []);
});

test('CB2 ngưỡng lệch giá: mặc định 30%, cấu hình chung (settings), riêng theo vật tư; chưa có lịch sử cùng NCC thì so với mọi NCC (cần ≥ 2 lần mua)', () => {
  const db = seed();
  const dong = (dg, ncc) => [Object.assign({}, daSai, { soLuong: 3, donGia: dg, thanhTien: 3 * dg, maNCC: ncc || 'A' })];
  const loai = (d, l) => KT.kiemTraChiPhi(d, l).canhBao.map((w) => w.loai);
  assert.deepEqual(loai(db, dong(900000)), []);                  // +28,6% < 30%
  assert.deepEqual(loai(db, dong(950000)), ['gia']);              // +35,7%
  db.settings.nguongLechGia = 40;
  assert.deepEqual(loai(db, dong(950000)), []);
  db.materials[0].nguongLechGia = 20;                             // ngưỡng riêng của vật tư thắng ngưỡng chung
  assert.deepEqual(loai(db, dong(900000)), ['gia']);
  assert.match(KT.kiemTraChiPhi(db, dong(900000)).canhBao[0].msg, /ngưỡng 20%/);
  // NCC B chưa mua đá: so với trung vị mọi NCC
  assert.match(KT.kiemTraChiPhi(seed(), dong(2000000, 'B')).canhBao[0].msg, /giá thường 700\.000 đ \(cao hơn 186%; trung vị 3 lần mua, ngưỡng 30%\)/);
  // vật tư chỉ có 1 lần mua ở NCC khác: chưa đủ để so
  assert.deepEqual(loai(seed(), [{ ngay: '2026-04-02', maCT: 'CT1', maNCC: 'A', maVT: 'XM', soLuong: 10, donGia: 500000, thanhTien: 5000000 }]), []);
});

test('CB3 nghi trùng: đã có dòng cùng NCC, cùng ngày, cùng vật tư, cùng thành tiền; hoặc hai dòng giống hệt trong cùng phiếu; sửa phiếu không tự báo trùng với chính nó', () => {
  const db = seed();
  const c0 = db.costs[0];
  const trung = { ngay: c0.ngay, maCT: 'CT2', maNCC: 'A', maVT: 'DA12', soLuong: 2, donGia: 700000, thanhTien: 1400000 };
  const kq = KT.kiemTraChiPhi(db, [trung]);
  assert.deepEqual(kq.canhBao.map((w) => w.loai), ['trung']);
  assert.match(kq.canhBao[0].msg, /đã có dòng cùng NCC, cùng ngày 01\/03\/2026, cùng vật tư, cùng thành tiền 1\.400\.000 đ/);
  assert.deepEqual(KT.kiemTraChiPhi(db, [trung], { boQua: [c0.id] }).canhBao, [], 'đang sửa chính dòng đó');
  const moi = Object.assign({}, trung, { ngay: '2026-05-05' });
  const hai = KT.kiemTraChiPhi(db, [moi, Object.assign({}, moi)]).canhBao;
  assert.deepEqual(hai.map((w) => [w.dong, w.loai]), [[1, 'trung']]);
  assert.match(hai[0].msg, /giống hệt dòng 1 của phiếu này/);
});

test('CB4 chặn cứng: thiếu ngày / công trình / NCC / mã vật tư, mã XX-CHUAXACDINH, thành tiền 0, số lượng / đơn giá âm', () => {
  const db = seed();
  const loi = (o, opts) => KT.kiemTraChiPhi(db, [Object.assign({}, daSai, o)], opts).loi.map((l) => l.cot + ':' + l.msg);
  assert.deepEqual(loi({ ngay: '' }), ['ngay:Thiếu ngày']);
  assert.deepEqual(loi({ maCT: '' }), ['maCT:Thiếu công trình']);
  assert.deepEqual(loi({ maNCC: '' }), ['maNCC:Thiếu nhà cung cấp']);
  assert.deepEqual(loi({ maVT: '' }), ['maVT:Thiếu mã vật tư']);
  assert.deepEqual(loi({ maVT: '' }, { choPhepKhongVT: () => true }), [], 'dòng cũ không có vật tư được giữ khi sửa');
  assert.match(loi({ maVT: 'XX-CHUAXACDINH' })[0], /^maVT:Mã vật tư "XX-CHUAXACDINH" là mã chưa xác định/);
  assert.match(loi({ maNCC: 'NCC_CHUAXACDINH' })[0], /^maNCC:.*chưa xác định/);
  assert.deepEqual(loi({ thanhTien: 0 }), ['thanhTien:Thành tiền phải lớn hơn 0']);
  assert.deepEqual(loi({ soLuong: -1, thanhTien: 5 }), ['soLuong:Số lượng không được âm']);
  assert.deepEqual(loi({ donGia: -1, thanhTien: 5 }), ['donGia:Đơn giá không được âm']);
});

test('CB5 phiếu chi trả NCC: công trình NCC không có chi phí; trả vượt số còn nợ (cộng dồn các dòng cùng công trình); chưa có số phiếu → báo sẽ tự cấp số', () => {
  const db = seed();
  const pc = (o) => Object.assign({ ngay: '2026-04-01', soPhieu: 'PC001/04', maNCC: 'A', maDuAn: 'CT1', noiDung: 'Trả đá', thu: 0, chi: 1000000 }, o);
  // A không có chi phí ở CT2
  const k1 = KT.kiemTraThuChi(db, [pc({ maDuAn: 'CT2' })]).canhBao;
  assert.deepEqual(k1.map((w) => w.loai), ['saict']);
  assert.match(k1[0].msg, /NCC Đá A không có chi phí nào ở công trình CT2/);
  // A còn nợ ở CT1 6.300.000 đ: trả 7.000.000 → vượt 700.000
  const k2 = KT.kiemTraThuChi(db, [pc({ chi: 7000000 })]).canhBao;
  assert.deepEqual(k2.map((w) => w.loai), ['travuot']);
  assert.match(k2[0].msg, /Trả NCC Đá A 7\.000\.000 đ ở công trình CT1 nhưng chỉ còn nợ 6\.300\.000 đ \(vượt 700\.000 đ\)/);
  assert.deepEqual(KT.kiemTraThuChi(db, [pc({ chi: 6300000 })]).canhBao, [], 'trả đúng số còn nợ');
  // hai dòng cùng công trình cộng dồn: dòng 2 mới vượt
  assert.deepEqual(KT.kiemTraThuChi(db, [pc({ chi: 5000000, noiDung: 'đợt 1' }), pc({ chi: 2000000, noiDung: 'đợt 2' })]).canhBao.map((w) => [w.dong, w.loai]), [[1, 'travuot']]);
  // chưa có số phiếu
  const k3 = KT.kiemTraThuChi(db, [pc({ soPhieu: '' })]).canhBao;
  assert.deepEqual(k3.map((w) => w.loai), ['sophieu']);
  assert.match(k3[0].msg, /tự cấp số PC001\/04/);
  assert.deepEqual(KT.canhBaoChuaXacNhan(k3, [pc({})]), [], 'thông báo số phiếu không cần xác nhận');
  // đối tượng không có công nợ (nhân viên, người nộp quỹ): không cảnh báo công nợ
  assert.deepEqual(KT.kiemTraThuChi(db, [pc({ maNCC: 'KHAC', maDuAn: 'CT2' })]).canhBao, []);
  // nghi trùng sổ thu chi
  assert.deepEqual(KT.kiemTraThuChi(db, [{ ngay: '2026-03-01', soPhieu: 'PT009/03', maNCC: '', maDuAn: '', noiDung: 'Nộp quỹ', thu: 50000000, chi: 0 }]).canhBao.map((w) => w.loai), ['trung']);
});

test('CB6 Cần xử lý dùng cùng lõi: dòng đã xác nhận cùng loại không báo lại (vẫn lọc xem được), loại khác vẫn báo', () => {
  const db = seed();
  db.costs.push(Object.assign({ id: 500, seq: 9, phieuId: 950, maHM: 'HM1', loaiCP: 'Vật tư', maNha: '', dienGiai: '', soPhieu: '', ghiChu: '' }, daSai));
  db.entries.push({ id: 501, seq: 2, ngay: '2026-04-03', soPhieu: 'PC001/04', maDuAn: 'CT2', maNCC: 'A', noiDung: 'Trả nhầm', thu: 0, chi: 100000, nguoiNhan: '', ghiChu: '' });
  const a0 = KT.anomalies(db, { today: '2026-04-05' });
  const keys = (a) => a.items.filter((i) => !i.daXacNhan).map((i) => i.key.split(':')[0] + ':' + (i.target.id || i.target.ma));
  assert.ok(keys(a0).includes('gia:500') && keys(a0).includes('soluong:500') && a0.items.some((i) => i.key.startsWith('congno:saict:501')));
  db.costs[db.costs.length - 1].xacNhan = { loai: ['gia', 'soluong'], lyDo: 'đúng giá khuyến mãi', at: '2026-04-02T08:00:00.000Z' };
  db.entries[1].xacNhan = { loai: ['saict'], lyDo: '', at: '2026-04-03T08:00:00.000Z' };
  const a1 = KT.anomalies(db, { today: '2026-04-05' });
  assert.ok(!keys(a1).includes('gia:500') && !keys(a1).includes('soluong:500'));
  assert.equal(a1.open, a0.open - 3);
  assert.equal(a1.soXacNhan, 3);
  const xn = a1.items.find((i) => i.key.startsWith('gia:500'));
  assert.equal(xn.daXacNhan.lyDo, 'đúng giá khuyến mãi');
  // xác nhận giá không che cảnh báo loại khác (dòng trùng)
  db.costs.push(Object.assign({}, db.costs[db.costs.length - 1], { id: 502, seq: 10, xacNhan: undefined }));
  const a2 = KT.anomalies(db, { today: '2026-04-05' });
  assert.ok(a2.items.some((i) => i.loai === 'trung' && !i.daXacNhan));
  db.costs[db.costs.length - 1].xacNhan = { loai: ['trung', 'gia', 'soluong'], lyDo: 'hai chuyến', at: '2026-04-03T00:00:00Z' };
  assert.ok(KT.anomalies(db, { today: '2026-04-05' }).items.some((i) => i.loai === 'trung' && i.daXacNhan), 'trùng đã xác nhận: chỉ còn dòng gốc chưa xác nhận');
});

/* ---------------- server: chặn, 409, xác nhận, lưu cờ ---------------- */

test('CB7 API phiếu nhập: giao diện (kiemTraCanhBao) bị 409 kèm cảnh báo, chưa lưu; "Vẫn lưu" ghi xacNhan { loai, lyDo, at } vào dòng; API cũ vẫn lưu và trả danh sách cảnh báo; chặn cứng luôn 400', async () => {
  const srv = await startServer({ seed: seed() });
  try {
    const n0 = (await srv.db()).costs.length;
    const body = { header: { ngay: daSai.ngay, maNCC: 'A', soPhieu: 'MH9' }, lines: [{ maCT: 'CT1', maVT: 'DA12', soLuong: 1000, donGia: 7500 }, { maCT: 'CT1', maVT: 'XM', soLuong: 5, donGia: 90000 }] };
    let r = await srv.call('POST', '/api/cost-slips', Object.assign({ kiemTraCanhBao: true }, body));
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'CAN_XAC_NHAN');
    assert.deepEqual(r.json.canhBao.map((w) => [w.dong, w.loai]), [[0, 'gia'], [0, 'soluong']]);
    assert.equal((await srv.db()).costs.length, n0, 'chưa lưu gì');
    // xác nhận thiếu một loại: vẫn 409
    r = await srv.call('POST', '/api/cost-slips', Object.assign({ kiemTraCanhBao: true, xacNhanCanhBao: { lyDo: 'x', ds: [{ dong: 0, loai: 'gia' }] } }, body));
    assert.equal(r.status, 409);
    const ok = await srv.ok('POST', '/api/cost-slips', Object.assign({ kiemTraCanhBao: true, xacNhanCanhBao: { lyDo: 'Giá chở cả chuyến', ds: [{ dong: 0, loai: 'gia' }, { dong: 0, loai: 'soluong' }] } }, body));
    assert.deepEqual(ok.canhBao.map((w) => [w.loai, w.daXacNhan]), [['gia', true], ['soluong', true]]);
    const luu = ok.db.costs.filter((c) => c.phieuId === ok.phieuId);
    assert.deepEqual(luu[0].xacNhan.loai, ['gia', 'soluong']);
    assert.equal(luu[0].xacNhan.lyDo, 'Giá chở cả chuyến');
    assert.ok(KT.isISODate(luu[0].xacNhan.at.slice(0, 10)));
    assert.equal(luu[1].xacNhan, undefined, 'dòng không có cảnh báo không gắn cờ');
    // lưu trên đĩa (cột xacNhan)
    assert.deepEqual(readStored(srv.dataDir).costs.find((c) => c.id === luu[0].id).xacNhan.loai, ['gia', 'soluong']);
    // sửa phiếu, gửi lại cờ cũ của dòng: không phải xác nhận lại; sửa đúng số thì cờ tự mất
    const sua = { header: body.header, lines: [Object.assign({}, body.lines[0], { xacNhan: luu[0].xacNhan }), body.lines[1]], kiemTraCanhBao: true };
    const r2 = await srv.ok('PUT', '/api/cost-slips/' + ok.phieuId, sua);
    assert.deepEqual(r2.db.costs.find((c) => c.phieuId === ok.phieuId && c.maVT === 'DA12').xacNhan.loai, ['gia', 'soluong']);
    sua.lines[0] = Object.assign({}, sua.lines[0], { soLuong: 10, donGia: 750000 });
    const r3 = await srv.ok('PUT', '/api/cost-slips/' + ok.phieuId, sua);
    assert.equal(r3.db.costs.find((c) => c.phieuId === ok.phieuId && c.maVT === 'DA12').xacNhan, undefined);
    // API cũ (không cờ): vẫn lưu, trả cảnh báo; dòng chưa xác nhận hiện ở Cần xử lý
    const r4 = await srv.ok('POST', '/api/cost-slips', { header: { ngay: '2026-04-09', maNCC: 'A' }, lines: [{ maCT: 'CT1', maVT: 'DA12', soLuong: 3, donGia: 70000 }] });
    assert.deepEqual(r4.canhBao.map((w) => [w.loai, w.daXacNhan]), [['gia', false]]);
    // chặn cứng: mã chưa xác định, thiếu mã vật tư (màn hình nhập), thành tiền 0
    let e = await srv.call('POST', '/api/cost-slips', { header: { ngay: '2026-04-09', maNCC: 'A' }, lines: [{ maCT: 'CT1', maVT: 'XM', soLuong: 1, donGia: 1 }, { maCT: 'CT1', maVT: 'XX-CHUAXACDINH', soLuong: 1, donGia: 5 }] });
    assert.equal(e.status, 400);
    assert.match(e.json.error, /^Dòng 2: Mã vật tư "XX-CHUAXACDINH" là mã chưa xác định/);
    e = await srv.call('POST', '/api/cost-slips', { kiemTraCanhBao: true, header: { ngay: '2026-04-09', maNCC: 'A', maHM: 'HM1' }, lines: [{ maCT: 'CT1', dienGiai: 'Công', thanhTien: 500000 }] });
    assert.equal(e.status, 400);
    assert.match(e.json.error, /Thiếu mã vật tư/);
    e = await srv.call('POST', '/api/costs', { ngay: '2026-04-09', maCT: 'CT1', maNCC: 'A', maVT: 'XM', soLuong: 3, donGia: 0 });
    assert.equal(e.status, 400);
    assert.match(e.json.error, /Thành tiền phải lớn hơn 0/);
  } finally { await srv.stop(); }
});

test('CB8 API phiếu chi: trả cho công trình NCC không có chi phí / trả vượt → 409; Vẫn lưu ghi cờ; phiếu chi chưa có số được tự cấp số; Cần xử lý không báo lại', async () => {
  const srv = await startServer({ seed: seed() });
  try {
    const dong = (o) => Object.assign({ ngay: '2026-04-01', soPhieu: '', maNCC: 'A', maDuAn: 'CT1', noiDung: 'Trả đá', chi: 7000000 }, o);
    let r = await srv.call('POST', '/api/entries/phieu', { kiemTraCanhBao: true, rows: [dong({}), dong({ maDuAn: 'CT2', chi: 200000, noiDung: 'nhầm?' })] });
    assert.equal(r.status, 409);
    assert.deepEqual(r.json.canhBao.map((w) => [w.dong, w.loai]).sort(), [[0, 'sophieu'], [0, 'travuot'], [1, 'saict']].sort());
    const ok = await srv.ok('POST', '/api/entries/phieu', { kiemTraCanhBao: true, xacNhanCanhBao: { lyDo: 'ứng trước', ds: [{ dong: 0, loai: 'travuot' }, { dong: 1, loai: 'saict' }] },
      rows: [dong({}), dong({ maDuAn: 'CT2', chi: 200000, noiDung: 'nhầm?' })] });
    assert.equal(ok.soPhieu, 'PC001/04', 'tự cấp số phiếu chi');
    const [e1, e2] = ok.ids.map((id) => ok.db.entries.find((x) => x.id === id));
    assert.equal(e1.soPhieu, 'PC001/04'); assert.equal(e2.soPhieu, 'PC001/04');
    assert.deepEqual(e1.xacNhan.loai, ['travuot']); assert.deepEqual(e2.xacNhan.loai, ['saict']);
    assert.equal(e1.xacNhan.lyDo, 'ứng trước');
    const a = KT.anomalies(ok.db);
    assert.ok(!a.items.some((i) => !i.daXacNhan && i.key.startsWith('congno:saict:' + e2.id)), 'không báo lại dòng đã xác nhận');
    assert.ok(!a.items.some((i) => !i.daXacNhan && i.key.startsWith('congno:ungdu:a')), 'ứng dư do khoản trả vượt đã xác nhận');
    assert.ok(a.items.some((i) => i.daXacNhan && i.key.startsWith('congno:saict:' + e2.id)), 'vẫn xem được ở bộ lọc dòng đã xác nhận');
    // sửa một dòng (PUT) giữ cờ khi còn cảnh báo
    const r2 = await srv.ok('PUT', '/api/entries/' + e2.id, Object.assign({}, e2, { noiDung: 'sửa nội dung', kiemTraCanhBao: true }));
    assert.deepEqual(r2.db.entries.find((x) => x.id === e2.id).xacNhan.loai, ['saict']);
    // API cũ: một dòng chi không số phiếu → tự cấp số kế tiếp
    const r3 = await srv.ok('POST', '/api/entries', { ngay: '2026-04-02', noiDung: 'Mua nước', chi: 50000, maNCC: 'B', maDuAn: 'CT2' });
    assert.equal(r3.soPhieu, 'PC002/04');
    // nháp: không cấp số
    const r4 = await srv.ok('POST', '/api/entries', { ngay: '2026-04-02', noiDung: 'Nháp', chi: 50000, trangThai: 'nhap' });
    assert.equal(r4.db.entries.find((x) => x.id === r4.id).soPhieu, '');
  } finally { await srv.stop(); }
});

test('CB9 nâng lược đồ 8 → 9: sao lưu trước, thêm cột xacNhan / nguongLechGia, dữ liệu cũ giữ nguyên và chạy bình thường; ngưỡng riêng của vật tư lưu được', async () => {
  const { DB_VERSION } = require('../lib/db');
  const srv0 = await startServer({ seed: seed() });
  await srv0.stop();
  const dir = srv0.dataDir;
  const c = new DatabaseSync(path.join(dir, 'ketoan.db'));
  c.exec('ALTER TABLE "costs" DROP COLUMN "xacNhan"');
  c.exec('ALTER TABLE "entries" DROP COLUMN "xacNhan"');
  c.exec('ALTER TABLE "materials" DROP COLUMN "nguongLechGia"');
  c.exec('PRAGMA user_version = 8');
  c.close();
  fs.readdirSync(path.join(dir, 'backups')).forEach((f) => fs.unlinkSync(path.join(dir, 'backups', f)));
  const v8 = readStored(dir);
  const srv = await startServer({ data: dir });
  try {
    const db = readStored(dir);
    assert.equal(db.schema, DB_VERSION);
    assert.deepEqual(db.costs, v8.costs);
    assert.deepEqual(db.entries, v8.entries);
    assert.equal(fs.readdirSync(path.join(dir, 'backups')).filter((f) => /truoc-nang-cap-luoc-do-9/.test(f)).length, 1);
    const cols = new DatabaseSync(path.join(dir, 'ketoan.db'), { readOnly: true });
    try {
      assert.ok(cols.prepare('PRAGMA table_info("costs")').all().some((x) => x.name === 'xacNhan'));
      assert.ok(cols.prepare('PRAGMA table_info("materials")').all().some((x) => x.name === 'nguongLechGia'));
    } finally { cols.close(); }
    const vt = db.materials.find((m) => m.ma === 'DA12');
    await srv.ok('PUT', '/api/materials/' + vt.id, { ma: 'DA12', ten: 'ĐÁ 1*2', dvt: 'm³', maHM: 'HM1', nguongLechGia: '15' });
    assert.equal(readStored(dir).materials.find((m) => m.ma === 'DA12').nguongLechGia, 15);
    const e = await srv.call('PUT', '/api/materials/' + vt.id, { ma: 'DA12', ten: 'ĐÁ 1*2', dvt: 'm³', maHM: 'HM1', nguongLechGia: '0' });
    assert.equal(e.status, 400);
    await srv.ok('PUT', '/api/settings', { heSoSoLuong: 20 });
    assert.equal(readStored(dir).settings.heSoSoLuong, 20);
  } finally { await srv.stop(); }
});

test('CB10 nhập Excel: không hỏi từng dòng, trả danh sách cảnh báo của các dòng mới (mã chưa xác định, giá lệch, số lượng bất thường)', async () => {
  const srvA = await startServer({ seed: seed() });
  let buf;
  try {
    // dòng sai đưa thẳng vào dữ liệu (như file Excel cũ) rồi xuất ra file chi phí
    await srvA.ok('POST', '/api/cost-slips', { header: { ngay: daSai.ngay, maNCC: 'A' }, lines: [{ maCT: 'CT1', maVT: 'DA12', soLuong: 1000, donGia: 7500 }] });
    const r = await srvA.call('GET', '/api/export/costs');
    assert.equal(r.status, 200);
    buf = r.body;
  } finally { await srvA.stop(); }
  const srvB = await startServer({ seed: seed() });
  try {
    // xóa dòng lịch sử cũ để file nhập vào là dòng mới; giữ lịch sử giá trong file (3 dòng 700.000 đ)
    const all = await srvB.db();
    await srvB.ok('POST', '/api/costs/delete', { ids: all.costs.map((c) => c.id) });
    const imp = await srvB.ok('POST', '/api/import?mode=merge&ten=chi-phi.xlsx&map=%7B%7D', buf);
    const bc = imp.result.canhBaoNhap;
    assert.ok(bc && bc.tong > 0, JSON.stringify(bc));
    assert.ok(bc.moi.costs >= 5);
    assert.ok(bc.ds.some((x) => /Đơn giá/.test(x.muc) && /DA12/.test(x.tieuDe)), JSON.stringify(bc.ds));
    assert.ok(bc.ds.some((x) => /Số lượng/.test(x.muc) && /DA12/.test(x.tieuDe)));
  } finally { await srvB.stop(); }
});

/* ---------------- giao diện ---------------- */

test('CB11 giao diện: Phiếu nhập — một pop-up gom mọi cảnh báo (số so sánh, ô Lý do, Sửa lại / Vẫn lưu); Sửa lại đưa con trỏ về ô có vấn đề; Vẫn lưu ghi cờ. Ghi chi: bảng Công nợ theo công trình khi chọn NCC, gợi ý công trình còn nợ', { skip: SKIP, timeout: 180000 }, async () => {
  const srv = await startServer({ seed: seed() });
  const { browser, page } = await openPage(srv, '#/cp-nhap');
  try {
    await page.fill('#cp-head [name=maNCC]', 'A');
    await page.locator('#cp-head [name=maNCC]').press('Tab');
    const o = (row, col) => page.locator('#cp-body [data-row="' + row + '"][data-col="' + col + '"]');
    await o(0, 'ct').fill('CT1'); await o(0, 'ct').press('Tab');
    await o(0, 'maVT').fill('DA12'); await o(0, 'maVT').press('Tab');
    await o(0, 'soLuong').fill('1000'); await o(0, 'soLuong').press('Tab');
    await o(0, 'donGia').fill('7500'); await o(0, 'donGia').press('Tab');
    await page.click('[data-act=save]');
    const pop = page.locator('.modal.canh-bao-nhap');
    await pop.waitFor();
    const txt = await pop.innerText();
    assert.match(txt, /ĐÁ 1\*2: đơn giá 7\.500 đ, giá thường 700\.000 đ \(thấp hơn 99%/);
    assert.match(txt, /số lượng 1\.000 m³, thường 2 đến 4 m³/);
    assert.equal(await pop.locator('#cbn [data-dong]').count(), 1, 'một dòng, hai cảnh báo trong cùng pop-up');
    await pop.locator('[data-act=sua]').click();
    await settle(page);
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.dataset.col), 'donGia');
    assert.equal((await srv.db()).costs.length, 4, 'chưa lưu');
    await page.click('[data-act=save]');
    await pop.waitFor();
    await page.fill('#cbn-ly-do', 'Giá khuyến mãi cả chuyến');
    await page.locator('.modal.canh-bao-nhap [data-act=luu]').click();
    await page.waitForFunction(() => !document.querySelector('.modal.canh-bao-nhap'));
    await settle(page);
    const c = (await srv.db()).costs.find((x) => x.donGia === 7500);
    assert.ok(c, 'đã lưu');
    assert.deepEqual(c.xacNhan.loai, ['gia', 'soluong']);
    assert.equal(c.xacNhan.lyDo, 'Giá khuyến mãi cả chuyến');

    // Ghi chi: chọn NCC → bảng công nợ theo công trình + gợi ý công trình còn nợ
    await page.evaluate(() => { location.hash = '#/ghi-thu-chi'; });
    await page.locator('#entry-page').waitFor();
    await page.fill('#entry-form [name=maNCC]', 'A');
    await page.locator('#entry-form [name=maNCC]').dispatchEvent('change');
    await settle(page);
    const bang = page.locator('#ncc-cong-no');
    assert.ok(await bang.isVisible());
    assert.match(await bang.innerText(), /CT1[\s\S]*13\.800\.000/);
    assert.equal(await page.locator('#phieu-dong [data-c=maDuAn]').first().inputValue(), 'CT1', 'gợi ý công trình đang còn nợ');
    // trả vượt + phiếu chưa số → pop-up; Vẫn lưu
    await page.locator('#phieu-dong [data-c=noiDung]').first().fill('Trả đá');
    await page.locator('#phieu-dong [data-c=chi]').first().fill('20tr');
    await page.fill('#entry-form [name=soPhieu]', '');
    await page.locator('#entry-form [name=soPhieu]').dispatchEvent('input');
    await page.click('#entry-page [data-act=save]');
    await pop.waitFor();
    assert.match(await pop.innerText(), /Trả vượt số còn nợ[\s\S]*chỉ còn nợ 13\.800\.000 đ/);
    await page.locator('.modal.canh-bao-nhap [data-act=luu]').click();
    await page.waitForFunction(() => !document.querySelector('#entry-page'));
    const e = (await srv.db()).entries.find((x) => x.noiDung === 'Trả đá');
    assert.deepEqual(e.xacNhan.loai, ['travuot']);
    assert.ok(e.soPhieu, 'có số phiếu');

    // Cần xử lý: bộ lọc dòng đã xác nhận
    await page.evaluate(() => { location.hash = '#/kiem-soat'; });
    await page.locator('#cxl-xn').waitFor();
    await page.check('#cxl-xn');
    await settle(page);
    const ds = await page.locator('[data-xac-nhan]').allInnerTexts();
    assert.ok(ds.some((t) => /Giá khuyến mãi cả chuyến/.test(t)), ds.join('|'));
  } finally { await browser.close(); await srv.stop(); }
});
