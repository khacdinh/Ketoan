'use strict';
/*
 * Cảnh báo khi nhập — phần chạy ở server (API lưu phiếu nhập chi phí, dòng chi phí, phiếu thu / chi).
 * Phép kiểm tra nằm ở public/js/shared.js (KT.kiemTraChiPhi, KT.kiemTraThuChi): đúng một module với giao diện và màn hình Cần xử lý.
 *
 *  - Lỗi chặn cứng → 400 (không lưu).
 *  - Cảnh báo mềm:
 *      body.kiemTraCanhBao === true (giao diện): còn cảnh báo chưa được xác nhận → 409 { code: 'CAN_XAC_NHAN', canhBao } và KHÔNG lưu;
 *        giao diện hiện pop-up, bấm "Vẫn lưu" thì gửi lại kèm body.xacNhanCanhBao = { lyDo, ds: [{ dong, loai }] }.
 *      không có cờ (API cũ, trợ lý AI): vẫn lưu, trả danh sách canhBao trong phản hồi; dòng chưa xác nhận hiện ở Cần xử lý.
 *  - Dòng đã xác nhận được ghi xacNhan = { loai: [...], lyDo, at } (cột xacNhan, lược đồ 9). Sửa dòng: gửi lại xacNhan cũ của dòng,
 *    chỉ giữ các loại còn đang cảnh báo (sửa đúng số rồi thì cờ tự mất; sai kiểu khác thì phải xác nhận lại).
 */
const KT = require('../public/js/shared.js');

module.exports = function createCanhBaoNhap({ HttpError, store }) {
  const LOAI = KT.CANH_BAO_XAC_NHAN;
  const chuoi = (v, max) => (v == null || typeof v === 'object' ? '' : String(v)).normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, max);

  // xacNhan gửi kèm một dòng (dòng đã lưu trước đây, đang sửa)
  function cleanXacNhan(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const loai = Array.from(new Set((Array.isArray(v.loai) ? v.loai : []).filter((l) => LOAI.includes(l))));
    if (!loai.length) return null;
    const at = typeof v.at === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v.at) ? v.at.slice(0, 40) : new Date().toISOString();
    return { loai, lyDo: chuoi(v.lyDo, 500), at };
  }

  // body.xacNhanCanhBao = { lyDo, ds: [{ dong, loai }] }: các cảnh báo người dùng vừa xem trong pop-up và bấm "Vẫn lưu"
  function cleanDaXem(body) {
    const x = body && body.xacNhanCanhBao;
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    const ds = (Array.isArray(x.ds) ? x.ds : []).filter((d) => d && Number.isInteger(Number(d.dong)) && LOAI.includes(d.loai))
      .map((d) => ({ dong: Number(d.dong), loai: d.loai })).slice(0, 5000);
    return { lyDo: chuoi(x.lyDo, 500), ds };
  }

  /**
   * kind: 'costs' | 'entries'; lines: bản ghi đã làm sạch sắp lưu (bị sửa tại chỗ: gắn / bỏ xacNhan);
   * goc: dữ liệu gửi lên của từng dòng (cùng thứ tự với lines); opts: { boQua, choPhepKhongVT, where(dong) → 'Dòng 3: ' }
   * Trả danh sách cảnh báo (kèm daXacNhan) để đưa vào phản hồi.
   */
  function apDung(kind, body, lines, goc, opts) {
    opts = opts || {};
    const kq = kind === 'costs' ? KT.kiemTraChiPhi(store.db, lines, opts) : KT.kiemTraThuChi(store.db, lines, opts);
    if (kq.loi.length) {
      const l = kq.loi[0];
      throw Object.assign(new HttpError(400, (opts.where ? opts.where(l.dong) : '') + l.msg), { extra: { loi: kq.loi } });
    }
    lines.forEach((l, i) => {
      const xn = cleanXacNhan(goc && goc[i] && goc[i].xacNhan);
      if (xn) l.xacNhan = xn; else delete l.xacNhan;
    });
    const daXem = cleanDaXem(body);
    const chua = KT.canhBaoChuaXacNhan(kq.canhBao, lines, daXem ? daXem.ds : null);
    if (body && body.kiemTraCanhBao === true && chua.length) {
      throw Object.assign(new HttpError(409, 'Có ' + chua.length + ' cảnh báo cần xem lại trước khi lưu'), { code: 'CAN_XAC_NHAN', extra: { canhBao: kq.canhBao } });
    }
    const now = new Date().toISOString();
    lines.forEach((l, i) => {
      const loaiNay = kq.canhBao.filter((w) => w.dong === i && LOAI.includes(w.loai)).map((w) => w.loai);
      const cu = l.xacNhan ? l.xacNhan.loai.filter((x) => loaiNay.includes(x)) : [];
      const moi = daXem ? loaiNay.filter((x) => daXem.ds.some((d) => d.dong === i && d.loai === x)) : [];
      const tat = Array.from(new Set(cu.concat(moi)));
      if (!tat.length) { delete l.xacNhan; return; }
      l.xacNhan = moi.length ? { loai: tat, lyDo: daXem.lyDo || (l.xacNhan && l.xacNhan.lyDo) || '', at: now } : Object.assign({}, l.xacNhan, { loai: tat });
    });
    return kq.canhBao.map((w) => ({ dong: w.dong, loai: w.loai, msg: w.msg, daXacNhan: KT.daXacNhan(lines[w.dong], w.loai) }));
  }

  // Phiếu chi chưa có số phiếu: cấp số kế tiếp (một số cho cả phiếu). Dòng nháp, khoản thu không cấp.
  function capSoPhieuChi(rows) {
    const can = rows.filter((r) => (r.chi || 0) > 0 && !r.soPhieu && r.trangThai !== 'nhap' && KT.isISODate(r.ngay));
    if (!can.length) return '';
    const so = KT.soChungTuTiep(store.db, 'chi', can[0].ngay).soPhieu;
    rows.forEach((r) => { if (!r.soPhieu && r.trangThai !== 'nhap') r.soPhieu = so; });
    return so;
  }

  // Ảnh chụp id trước khi nhập Excel (để biết dòng nào mới vào)
  function idHienCo() {
    return { costs: new Set(store.db.costs.map((c) => c.id)), entries: new Set(store.db.entries.map((e) => e.id)) };
  }

  /**
   * Nhập Excel: không hỏi từng dòng, mà lập danh sách cảnh báo của các dòng MỚI vào sau khi nhập.
   *  - "Chặn" = dòng mà màn hình nhập sẽ không cho lưu (mã chưa xác định, thành tiền 0…): vẫn nhập để không mất dữ liệu, cần sửa;
   *  - còn lại = đúng các cảnh báo của Kiểm soát › Cần xử lý (KT.anomalies) liên quan tới dòng mới (giá, số lượng, trùng, công nợ…).
   * Trả { tong, ds: [{ muc, loai, sheet, ngay, tieuDe, chiTiet, soTien }] } (tối đa 2000 dòng).
   */
  function baoCaoSauNhap(truoc) {
    const db = store.db;
    const moiCP = db.costs.filter((c) => !truoc.costs.has(c.id));
    const moiTC = db.entries.filter((e) => !truoc.entries.has(e.id));
    const idCP = new Set(moiCP.map((c) => c.id));
    const idTC = new Set(moiTC.map((e) => e.id));
    const ds = [];
    // dòng chi phí không có mã vật tư nhưng có hạng mục là cách ghi cũ hợp lệ (nhân công, phí) — không coi là chặn
    const kq = KT.kiemTraChiPhi(db, moiCP, { choPhepKhongVT: (l) => !!l.maHM, boQua: idCP });
    kq.loi.forEach((l) => {
      const c = moiCP[l.dong];
      ds.push({ muc: 'Chặn khi nhập tay', loai: 'Chi phí', ngay: c.ngay, tieuDe: l.msg, chiTiet: [c.maCT, c.maNCC, c.maVT || c.dienGiai, c.soPhieu].filter(Boolean).join(' · '), soTien: c.thanhTien });
    });
    const coMoi = (t) => {
      if (!t) return false;
      if (t.kind === 'costs') return (t.ids || [t.id]).some((i) => idCP.has(i));
      if (t.kind === 'entries') return (t.ids || [t.id]).some((i) => idTC.has(i));
      if (t.kind === 'slip') return moiCP.some((c) => c.phieuId === t.phieuId);
      if (t.kind === 'ncc') return moiCP.some((c) => KT.keyOf(c.maNCC) === KT.keyOf(t.ma)) || moiTC.some((e) => KT.keyOf(e.maNCC) === KT.keyOf(t.ma));
      return false;
    };
    if (moiCP.length || moiTC.length) {
      KT.anomalies(db).items.forEach((it) => {
        if (it.ignored || it.daXacNhan || !coMoi(it.target)) return;
        ds.push({ muc: KT.ANOMALY_TYPES[it.loai] || it.loai, loai: it.target.kind === 'entries' ? 'Sổ thu chi' : it.target.kind === 'ncc' ? 'Công nợ NCC' : 'Chi phí',
          ngay: it.ngay || '', tieuDe: it.tieuDe, chiTiet: it.chiTiet, soTien: it.soTien || 0 });
      });
    }
    return { tong: ds.length, moi: { costs: moiCP.length, entries: moiTC.length }, ds: ds.slice(0, 2000) };
  }

  return { apDung, capSoPhieuChi, cleanXacNhan, idHienCo, baoCaoSauNhap };
};
