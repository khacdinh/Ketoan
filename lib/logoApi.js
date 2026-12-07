'use strict';
/*
 * Logo đơn vị (đổi được trong Cài đặt): hiện ở đầu menu, màn hình đăng nhập / kích hoạt, biểu tượng tab trình duyệt.
 * - File ở <thư mục dữ liệu>/logo/logo.<png|jpg|webp> (tên do máy chủ đặt, kiểu nhận ra từ nội dung file, không nhận SVG vì SVG chứa
 *   được mã chạy). Không có file → logo mặc định public/img/logo-dien-thuy-hinh.png.
 * - settings.logoV tăng mỗi lần đổi để giao diện tải lại ảnh (/api/logo?v=…); settings.logoRieng = đang dùng logo riêng.
 * - Không nằm trong bản sao lưu .db (chỉ là file ảnh); bản sao lưu .zip cũng không kèm — đổi máy thì chọn lại logo.
 * Routes: GET /api/logo (công khai: màn hình đăng nhập / kích hoạt cũng cần), PUT /api/logo (thân = file ảnh), DELETE /api/logo.
 */
const fs = require('fs');
const path = require('path');
const { sniff } = require('./attachApi');

const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const TOI_DA = 2 * 1024 * 1024;

module.exports = function createLogoApi(ctx) {
  const { store, HttpError, readBody, ok, send, trace, macDinh } = ctx;
  const dir = () => path.join(store.dir, 'logo');

  function fileHienTai() {
    for (const ext of Object.keys(MIME)) {
      const f = path.join(dir(), 'logo.' + ext);
      if (fs.existsSync(f)) return { f, ext };
    }
    return null;
  }

  function xoaHet() {
    Object.keys(MIME).forEach((ext) => { try { fs.unlinkSync(path.join(dir(), 'logo.' + ext)); } catch (e) { /* không có */ } });
  }

  function doiPhienBan(req, label, before) {
    const s = store.db.settings;
    s.logoV = (Number(s.logoV) || 0) + 1;
    s.logoRieng = !!fileHienTai();
    trace.log(req, 'cai-dat', 'settings', 'settings', { logo: before }, { logo: label }, { label: 'Logo đơn vị: ' + label });
    store.save();
  }

  async function handle(req, res, url) {
    if (url.pathname !== '/api/logo') return false;
    const m = req.method;
    if (m === 'GET') {
      const cur = fileHienTai();
      const f = cur ? cur.f : macDinh;
      const buf = fs.readFileSync(f);
      send(res, 200, buf, { 'Content-Type': cur ? MIME[cur.ext] : 'image/png', 'Cache-Control': url.searchParams.has('v') ? 'private, max-age=31536000' : 'no-store' });
      return true;
    }
    if (m === 'PUT') {
      const buf = await readBody(req, TOI_DA);
      if (!buf.length) throw new HttpError(400, 'Chưa chọn file ảnh');
      const ext = sniff(buf);
      if (!MIME[ext]) throw new HttpError(400, 'Logo phải là ảnh PNG, JPG hoặc WEBP (tối đa 2 MB)');
      const before = fileHienTai() ? 'logo riêng' : 'mặc định';
      fs.mkdirSync(dir(), { recursive: true });
      const tmp = path.join(dir(), '.dang-ghi-' + process.pid);
      fs.writeFileSync(tmp, buf);
      xoaHet();
      fs.renameSync(tmp, path.join(dir(), 'logo.' + ext));
      doiPhienBan(req, 'ảnh ' + ext.toUpperCase() + ' ' + Math.round(buf.length / 1024) + ' KB', before);
      ok(res);
      return true;
    }
    if (m === 'DELETE') {
      const before = fileHienTai() ? 'logo riêng' : 'mặc định';
      xoaHet();
      doiPhienBan(req, 'dùng logo mặc định', before);
      ok(res);
      return true;
    }
    return false;
  }

  return { handle, fileHienTai };
};
