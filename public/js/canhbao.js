/* global KT */
// Pop-up cảnh báo khi nhập (Phiếu nhập chi phí, Ghi thu / chi). Phép kiểm tra ở shared.js (KT.kiemTraChiPhi / KT.kiemTraThuChi),
// server kiểm tra lại đúng phép đó: giao diện gửi kiemTraCanhBao = true, còn cảnh báo chưa xác nhận thì server trả 409 kèm danh sách.
import { esc, icon, openModal } from './ui.js';

// Mọi cảnh báo của phiếu gom vào MỘT pop-up, theo từng dòng. canhBao: [{ dong, loai, msg }]; nhanDong(dong) → 'Dòng 3'.
// Trả Promise: { luu: true, lyDo } (Vẫn lưu) hoặc { luu: false, dau } (Sửa lại; dau = cảnh báo đầu tiên để đặt con trỏ).
export function hoiCanhBao({ tieuDe, canhBao, nhanDong, lyDo }) {
  const canXN = canhBao.filter((w) => KT.CANH_BAO_XAC_NHAN.includes(w.loai));
  const thongBao = canhBao.filter((w) => !KT.CANH_BAO_XAC_NHAN.includes(w.loai));
  const theoDong = new Map();
  canXN.forEach((w) => { if (!theoDong.has(w.dong)) theoDong.set(w.dong, []); theoDong.get(w.dong).push(w); });
  const dongs = Array.from(theoDong.keys()).sort((a, b) => a - b);
  return new Promise((resolve) => {
    let xong = false;
    const m = openModal({
      title: tieuDe || ('Kiểm tra lại ' + canXN.length + ' cảnh báo trước khi lưu'),
      cls: 'canh-bao-nhap',
      body: '<div id="cbn" data-so="' + canXN.length + '">' +
        '<p class="leading-relaxed text-ink-2">Phần mềm thấy ' + (canXN.length === 1 ? 'một điểm' : '<b class="text-ink">' + canXN.length + '</b> điểm') +
        ' khác thường. Kiểm tra lại; nếu đúng thì bấm <b class="text-ink">Vẫn lưu</b> (có ghi lại lý do và thời điểm vào từng dòng).</p>' +
        '<ul class="mt-3 divide-y divide-rule border border-rule">' + dongs.map((d) =>
          '<li class="px-3 py-2.5" data-dong="' + d + '"><div class="text-[12.5px] font-semibold uppercase tracking-wide text-ink-3">' + esc(nhanDong ? nhanDong(d) : 'Dòng ' + (d + 1)) + '</div>' +
          theoDong.get(d).map((w) => '<p class="mt-1 flex items-start gap-1.5 text-[13.5px] leading-snug text-ink" data-loai="' + esc(w.loai) + '">' + icon('warnTri', 'mt-0.5 flex-none text-caution') +
            '<span><b class="font-semibold">' + esc(KT.CANH_BAO_NHAP[w.loai] || w.loai) + ':</b> ' + esc(w.msg) + '</span></p>').join('') + '</li>').join('') + '</ul>' +
        (thongBao.length ? thongBao.map((w) => '<p class="mt-2 flex items-start gap-1.5 text-[13px] text-ink-2" data-loai="' + esc(w.loai) + '">' + icon('info', 'mt-0.5 flex-none') + '<span>' + esc(w.msg) + '</span></p>').join('') : '') +
        '<label class="field mt-3"><span class="label">Lý do (không bắt buộc)</span><input class="input" id="cbn-ly-do" maxlength="500" value="' + esc(lyDo || '') + '" placeholder="VD: giá khuyến mãi, mua cả chuyến lớn, hai chuyến xe khác nhau"></label>' +
        '</div>',
      footer: '<span class="flex-1"></span><button type="button" class="btn btn-secondary" data-act="sua" autofocus>' + icon('edit') + 'Sửa lại</button>' +
        '<button type="button" class="btn btn-primary" data-act="luu">' + icon('check') + 'Vẫn lưu</button>',
      onClose() { if (!xong) resolve({ luu: false, dau: canXN[0] || null }); }
    });
    m.el.querySelector('[data-act=sua]').addEventListener('click', () => m.close());
    m.el.querySelector('[data-act=luu]').addEventListener('click', () => {
      xong = true;
      const ly = m.el.querySelector('#cbn-ly-do').value.trim();
      m.close();
      resolve({ luu: true, lyDo: ly });
    });
    m.el.querySelector('#cbn-ly-do').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); m.el.querySelector('[data-act=luu]').click(); }
    });
  });
}

// Lưu có kiểm tra cảnh báo. goi(body) gọi API; body được gắn kiemTraCanhBao và (sau khi bấm Vẫn lưu) xacNhanCanhBao.
// canhBaoTruoc: cảnh báo kiểm tra ngay trên máy (để hiện pop-up không phải chờ server). Server phát hiện thêm (dữ liệu vừa đổi) → hỏi lại.
// Trả kết quả API, hoặc null nếu người dùng chọn Sửa lại (đã gọi onSuaLai(cảnh báo đầu)).
export async function luuCoCanhBao({ body, goi, canhBaoTruoc, dongs, nhanDong, onSuaLai, tieuDe }) {
  let ds = (canhBaoTruoc || []).slice();
  let lyDo = '';
  const daXem = [];
  for (let lan = 0; lan < 3; lan++) {
    const chua = KT.canhBaoChuaXacNhan(ds, dongs, daXem);
    if (chua.length) {
      const kq = await hoiCanhBao({ tieuDe, canhBao: chua.concat(ds.filter((w) => !KT.CANH_BAO_XAC_NHAN.includes(w.loai))), nhanDong, lyDo });
      if (!kq.luu) { if (onSuaLai) onSuaLai(kq.dau); return null; }
      lyDo = kq.lyDo;
      chua.forEach((w) => daXem.push({ dong: w.dong, loai: w.loai }));
    }
    const gui = Object.assign({}, body, { kiemTraCanhBao: true }, daXem.length ? { xacNhanCanhBao: { lyDo, ds: daXem } } : {});
    try {
      return await goi(gui);
    } catch (err) {
      if (!(err && err.status === 409 && err.data && err.data.code === 'CAN_XAC_NHAN')) throw err;
      ds = err.data.canhBao || [];
    }
  }
  throw new Error('Dữ liệu vừa thay đổi liên tục, chưa lưu được. Thử lại.');
}

// Sau khi nhập Excel: không bật pop-up từng dòng, mà hiện danh sách cảnh báo của các dòng mới vào (bc từ server: { tong, moi, ds }),
// có nút tải về file CSV (mở bằng Excel) để dò lại.
export function moBaoCaoNhap(bc, tenFile) {
  if (!bc || !bc.tong) return null;
  const ds = bc.ds || [];
  const m = openModal({
    title: 'Cảnh báo sau khi nhập Excel',
    size: 'wide',
    body: '<div id="bc-nhap"><p class="leading-relaxed text-ink-2">Đã nhập xong' + (tenFile ? ' <b class="text-ink">' + esc(tenFile) + '</b>' : '') + '. Có <b class="text-ink">' + bc.tong + '</b> cảnh báo ở các dòng mới vào ' +
      '(nhập Excel không hỏi từng dòng). Dòng mục <b class="text-ink">Chặn khi nhập tay</b> là dòng mà màn hình nhập sẽ không cho lưu — vẫn được nhập để không mất dữ liệu, cần sửa lại. ' +
      'Các cảnh báo này cũng nằm ở <a href="#/kiem-soat">Kiểm soát › Cần xử lý</a>.</p>' +
      '<div class="mt-3 max-h-[55vh] overflow-auto"><table class="ledger ledger-compact"><thead><tr><th>Mục</th><th>Sổ</th><th>Ngày</th><th>Nội dung</th><th class="num money">Số tiền</th></tr></thead><tbody>' +
      ds.slice(0, 500).map((x) => '<tr><td class="whitespace-nowrap' + (/^Chặn/.test(x.muc) ? ' text-alert' : '') + '">' + esc(x.muc) + '</td><td class="whitespace-nowrap">' + esc(x.loai) + '</td><td class="whitespace-nowrap">' + esc(x.ngay ? KT.fmtDate(x.ngay) : '') + '</td>' +
        '<td><div>' + esc(x.tieuDe) + '</div><div class="text-[12px] text-ink-3">' + esc(x.chiTiet || '') + '</div></td><td class="num money">' + (x.soTien ? KT.fmtMoney(x.soTien) : '') + '</td></tr>').join('') +
      '</tbody></table></div>' + (ds.length > 500 ? '<p class="mt-2 text-[12.5px] text-ink-3">Hiện 500 / ' + ds.length + ' dòng; tải file để xem đủ.</p>' : '') + '</div>',
    footer: '<button type="button" class="btn btn-secondary" data-act="csv">' + icon('download') + 'Tải danh sách (CSV)</button><span class="flex-1"></span>' +
      '<a class="btn btn-ghost" href="#/kiem-soat" data-act="cxl">Mở Cần xử lý</a><button type="button" class="btn btn-primary" data-act="dong">Đóng</button>'
  });
  m.el.querySelector('[data-act=dong]').addEventListener('click', () => m.close());
  m.el.querySelector('[data-act=cxl]').addEventListener('click', () => m.close());
  m.el.querySelector('#bc-nhap a').addEventListener('click', () => m.close());
  m.el.querySelector('[data-act=csv]').addEventListener('click', () => {
    const o = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const csv = '﻿' + [['Mục', 'Sổ', 'Ngày', 'Nội dung', 'Chi tiết', 'Số tiền']].concat(ds.map((x) => [x.muc, x.loai, x.ngay, x.tieuDe, x.chiTiet, x.soTien || ''])).map((r) => r.map(o).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'CanhBaoSauKhiNhap_' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  });
  return m;
}
