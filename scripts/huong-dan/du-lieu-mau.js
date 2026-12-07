// Dữ liệu MẪU (bịa) để chụp ảnh hướng dẫn — không dùng dữ liệu thật. Chạy khi server demo (cổng 3981, KETOAN_DATA=thư mục dữ liệu sạch) đang chạy.
const BASE = 'http://127.0.0.1:3981';
async function call(method, url, body) {
  const r = await fetch(BASE + url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(method + ' ' + url + ' -> ' + r.status + ' ' + (j.error || ''));
  return j;
}
(async () => {
  await call('PUT', '/api/settings', { tenDonVi: 'CÔNG TY TNHH XÂY DỰNG VÍ DỤ', diaChi: '12 Đường Mẫu, Quận Hải Châu, Đà Nẵng', giamDoc: 'Nguyễn Văn An', keToanTruong: 'Trần Thị Bình', thuQuy: 'Lê Thị Cúc', nguoiLap: 'Trần Thị Bình' });
  await call('POST', '/api/projects', { ma: 'CT01', ten: 'Nhà phố anh Hùng - Hải Châu', nganSach: 1500000000, ngayKhoiCong: '2026-08-01', diaChi: '45 Lê Duẩn, Đà Nẵng' });
  await call('POST', '/api/projects', { ma: 'CT02', ten: 'Biệt thự chị Mai - Sơn Trà', nganSach: 3200000000, ngayKhoiCong: '2026-09-15', diaChi: '8 Võ Nguyên Giáp, Đà Nẵng' });
  await call('POST', '/api/projects', { ma: 'CT03', ten: 'Quán cà phê Góc Phố', nganSach: 650000000, ngayKhoiCong: '2026-10-10', diaChi: '102 Nguyễn Văn Linh, Đà Nẵng' });
  for (const [ma, ten, loai, sdt] of [['NCC01', 'Cửa hàng VLXD Hòa Phát', 'Vật tư', '0905 111 222'], ['NCC02', 'Công ty Bê tông Miền Trung', 'Vật tư', '0236 3888 999'], ['NCC03', 'Đội thợ nề Tám Hưng', 'Nhân công', '0914 333 444'], ['NCC04', 'Thép Việt Đà Nẵng', 'Vật tư', '0236 3777 555']]) {
    await call('POST', '/api/suppliers', { ma, ten, loai, sdt, diaChi: 'Đà Nẵng' });
  }
  await call('POST', '/api/houses', { ma: 'N1', ten: 'Nhà số 1', maCT: 'CT03' }).catch(() => {});
  // Sổ thu chi
  const e = (ngay, soPhieu, maDuAn, maNCC, noiDung, thu, chi, extra) => call('POST', '/api/entries', Object.assign({ ngay, soPhieu, maDuAn, maNCC, noiDung, thu, chi }, extra || {}));
  await e('2026-11-02', 'PT001/11', 'CT01', '', 'Chủ đầu tư tạm ứng đợt 1 công trình CT01', 500000000, 0, { nguoiNhan: '' });
  await e('2026-11-02', 'PT002/11', 'CT02', '', 'Chủ đầu tư tạm ứng đợt 1 công trình CT02', 800000000, 0);
  await e('2026-11-03', 'PC001/11', 'CT01', 'NCC01', 'Trả tiền vật liệu xây dựng', 0, 45000000, { nguoiNhan: 'Cửa hàng VLXD Hòa Phát' });
  await e('2026-11-05', 'PC002/11', 'CT02', 'NCC02', 'Thanh toán bê tông thương phẩm đợt 1', 0, 120000000, { nguoiNhan: 'Công ty Bê tông Miền Trung' });
  await e('2026-11-06', 'PC003/11', 'CT01', 'NCC03', 'Ứng tiền công thợ nề', 0, 30000000, { nguoiNhan: 'Tám Hưng' });
  await e('2026-11-08', 'PT003/11', 'CT03', '', 'Chủ đầu tư tạm ứng công trình CT03', 200000000, 0);
  // Phiếu nhập chi phí
  const slip = (ngay, soPhieu, maNCC, lines) => call('POST', '/api/cost-slips', { header: { ngay, soPhieu, maNCC }, lines });
  await slip('2026-11-03', 'MH0001/11', 'NCC01', [{ maCT: 'CT01', maVT: 'VL-CATXAY', soLuong: 20, donGia: 280000 }, { maCT: 'CT01', maVT: 'VL-CATTO', soLuong: 12, donGia: 300000 }, { maCT: 'CT02', maVT: 'VL-CATXAY', soLuong: 15, donGia: 280000 }]);
  await slip('2026-11-05', 'MH0002/11', 'NCC02', [{ maCT: 'CT02', maVT: 'BT-M250', soLuong: 36, donGia: 1450000 }, { maCT: 'CT02', maVT: 'BT-M300', soLuong: 18, donGia: 1520000 }]);
  await slip('2026-11-07', 'MH0003/11', 'NCC04', [{ maCT: 'CT01', maVT: 'ST-D10', soLuong: 120, donGia: 98000 }, { maCT: 'CT01', maVT: 'ST-D12', soLuong: 80, donGia: 142000 }, { maCT: 'CT01', maVT: 'ST-BUOC', soLuong: 150, donGia: 22000 }]);
  await slip('2026-11-09', 'MH0004/11', 'NCC03', [{ maCT: 'CT01', dienGiai: 'Công thợ nề xây tường tầng 1', thanhTien: 38000000 }]);
  console.log('seed xong');
})().catch((e) => { console.error(e.message); process.exit(1); });
