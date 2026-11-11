// Bản quyền: màn hình nhập key kích hoạt (máy chủ: lib/banQuyen.js, /api/ban-quyen). Chỉ hiện khi máy chủ báo cần kích hoạt
// (bản đóng gói exe); chạy `node server.js` để phát triển thì canKichHoat = false và không có bước nào thêm.
import { $, esc, icon, busy, toast, onBanQuyenNeeded } from './ui.js';

export const BQ = { tt: null };
let dangMo = null;

async function goi(method, url, body) {
  const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  let d = {};
  try { d = await res.json(); } catch (e) { /* để trống */ }
  if (!res.ok || d.ok === false) throw new Error(d.error || 'Lỗi ' + res.status);
  return d;
}

const ngayVN = (s) => (s ? s.split('-').reverse().join('/') : '');

export async function napBanQuyen() {
  BQ.tt = await goi('GET', '/api/ban-quyen');
  return BQ.tt;
}

// Gọi đầu tiên khi mở phần mềm: chưa kích hoạt → chờ người dùng nhập key hợp lệ
export async function kiemBanQuyen() {
  const tt = await napBanQuyen();
  if (tt.canKichHoat && !tt.hopLe) await manHinhKichHoat(tt);
  else if (tt.canKichHoat && tt.han && tt.conNgay <= 15) toast('Key kích hoạt còn ' + tt.conNgay + ' ngày (hết hạn sau ngày ' + ngayVN(tt.han) + '). Liên hệ nhà cung cấp phần mềm để gia hạn.', 'info');
}

export function manHinhKichHoat(tt) {
  if (dangMo) return dangMo;
  dangMo = new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'auth-screen';
    wrap.id = 'ban-quyen';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-labelledby', 'bq-tieu-de');
    $('#auth-root').appendChild(wrap);
    const loiDau = tt && tt.daNhapKey && tt.loi ? tt.loi : '';
    wrap.innerHTML = '<form class="auth-card" id="bq-form" novalidate>' +
      '<div class="auth-brand"><span class="logo"><img src="/api/logo" alt=""></span><div><div class="text-[16px] font-bold">Kế Toán Công Trình</div><div class="text-[12.5px] text-ink-3">Phần mềm kế toán</div></div></div>' +
      '<h1 id="bq-tieu-de">Kích hoạt phần mềm</h1>' +
      '<p class="mt-1 text-[13.5px] text-ink-2">Nhập key kích hoạt do nhà cung cấp phần mềm gửi. Nếu key cấp riêng cho máy này, hãy gửi <b>mã máy</b> bên dưới cho nhà cung cấp.</p>' +
      '<div class="mt-4 flex flex-col gap-3">' +
      '<div class="field"><span class="label">Mã máy</span><div class="flex gap-2"><input class="input font-mono flex-1" id="bq-ma-may" readonly value="' + esc((tt && tt.maMay) || '') + '">' +
      '<button type="button" class="btn" id="bq-chep" title="Chép mã máy">' + icon('copy') + 'Chép</button></div></div>' +
      '<label class="field"><span class="label">Key kích hoạt</span><textarea name="key" id="bq-key" class="input font-mono text-[12px]" rows="4" spellcheck="false" autocomplete="off" placeholder="KTCT1-…" autofocus></textarea></label>' +
      '<p class="form-error" id="bq-loi" role="alert"' + (loiDau ? '' : ' hidden') + '>' + (loiDau ? icon('warn') + '<span>' + esc(loiDau) + '</span>' : '') + '</p>' +
      '<button type="submit" class="btn btn-primary w-full justify-center">' + icon('check') + 'Kích hoạt</button>' +
      '</div></form>';
    const fm = $('#bq-form', wrap);
    const loi = $('#bq-loi', wrap);
    const hienLoi = (m) => { loi.hidden = !m; loi.innerHTML = m ? icon('warn') + '<span>' + esc(m) + '</span>' : ''; };
    setTimeout(() => { const k = $('#bq-key', wrap); if (k) k.focus(); }, 20);
    $('#bq-chep', wrap).addEventListener('click', async () => {
      const o = $('#bq-ma-may', wrap);
      try { await navigator.clipboard.writeText(o.value); toast('Đã chép mã máy'); } catch (e) { o.select(); document.execCommand('copy'); toast('Đã chép mã máy'); }
    });
    fm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const key = fm.elements.key.value.replace(/\s+/g, '');
      if (!key) { hienLoi('Dán key kích hoạt vào ô trên'); fm.elements.key.focus(); return; }
      const done = busy(fm.querySelector('[type=submit]'), 'Đang kiểm tra…');
      try {
        BQ.tt = await goi('POST', '/api/ban-quyen/kich-hoat', { key });
        wrap.remove();
        dangMo = null;
        toast('Đã kích hoạt cho: ' + BQ.tt.ten + (BQ.tt.han ? ' — dùng đến hết ngày ' + ngayVN(BQ.tt.han) : ''));
        resolve(true);
      } catch (err) {
        done();
        hienLoi(err.message);
        fm.elements.key.focus();
      }
    });
  });
  return dangMo;
}

// Key hết hạn khi phần mềm đang mở: máy chủ trả 402 → hiện lại màn hình kích hoạt rồi gửi lại yêu cầu
onBanQuyenNeeded(async () => {
  let tt = BQ.tt;
  try { tt = await napBanQuyen(); } catch (e) { /* dùng trạng thái cũ */ }
  return manHinhKichHoat(tt);
});
