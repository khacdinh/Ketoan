#!/usr/bin/env node
'use strict';
/*
 * Tạo file Excel "Hướng dẫn sử dụng đầy đủ" (có ảnh chụp màn hình) cho bản bàn giao.
 *
 *   1. Dựng dữ liệu mẫu:  KETOAN_DATA=<thư mục tạm> PORT=3981 node server.js   rồi   node scripts/huong-dan/du-lieu-mau.js
 *        (thư mục tạm: node scripts/tao-du-lieu-sach.js --nguon data --dich <thư mục tạm> — dữ liệu thật KHÔNG đưa vào ảnh)
 *   2. Chụp ảnh:           node scripts/huong-dan/chup-anh.js <thư mục ảnh>
 *   3. Tạo file:           node scripts/huong-dan/tao-excel.js --anh <thư mục ảnh> --ra tai-lieu/HUONG_DAN_SU_DUNG.xlsx
 *
 * Nội dung bám sách hướng dẫn HUONG_DAN_SU_DUNG.md. Dùng exceljs (đã có trong dự án).
 */
const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');

const o = {};
for (let i = 2; i < process.argv.length; i++) if (process.argv[i].startsWith('--')) o[process.argv[i].slice(2)] = process.argv[++i];
const ANH = path.resolve(o.anh || 'anh');
const RA = path.resolve(o.ra || 'HUONG_DAN_SU_DUNG.xlsx');

const MAU = { cover: 'FF3E4248', vang: 'FFB8963F', dau: 'FFE8E0CB', nen: 'FFFDFDFB', chu: 'FF25282D', chu2: 'FF4A4F56', xanh: 'FF1D6B47', luu: 'FFF6F0DD' };
const COT = { A: 3, B: 28, C: 66, D: 46 };
const ANH_RONG = 1000; // px
const ANH_CAO = Math.round(ANH_RONG * 860 / 1440);

/* ======================== NỘI DUNG ======================== */
// Mỗi sheet: { ten, tieuDe, mota, khoi: [...] }. Khối: { h } tiêu đề mục · { p } đoạn văn · { buoc: [[Thao tác, Cách làm, Lưu ý?]] }
// · { bang: { dau: [...], dong: [[...]] } } · { anh: 'tên-file', chuThich } · { luuY } khung lưu ý.
const SHEETS = [];

SHEETS.push({
  ten: '1. Bắt đầu', tieuDe: 'Bắt đầu: mở phần mềm, kích hoạt, quy trình làm việc hằng ngày',
  mota: 'Phần mềm chạy ngay trên máy tính của bạn, không cần Internet và không cần cài Node.js. Dữ liệu nằm trong thư mục DuLieu cạnh phần mềm.',
  khoi: [
    { h: 'A. Mở phần mềm lần đầu' },
    { buoc: [
      ['1. Giải nén', 'Giải nén thư mục KeToanCongTrinh ra chỗ ghi được, ví dụ D:\\KeToanCongTrinh hoặc trong Documents.', 'Không để trong C:\\Program Files (phần mềm không ghi được dữ liệu ở đó).'],
      ['2. Tạo biểu tượng', 'Bấm đúp TaoBieuTuongDesktop.bat MỘT lần. Trên Desktop xuất hiện biểu tượng "Kế Toán Công Trình".', 'Dời thư mục sang nơi khác thì bấm lại file này.'],
      ['3. Mở phần mềm', 'Bấm biểu tượng trên Desktop (hoặc bấm đúp KhoiDong.bat). Cửa sổ đen hiện ra và trình duyệt tự mở trang http://localhost:3939.', 'GIỮ cửa sổ đen mở khi làm việc. Đóng cửa sổ đen thì phần mềm tắt (dữ liệu đã được lưu sẵn).'],
      ['4. Kích hoạt', 'Lần đầu hiện màn hình "Kích hoạt phần mềm": bấm Chép ở ô Mã máy, gửi mã máy cho nhà cung cấp; nhận key (bắt đầu bằng KTCT1-), dán vào ô Key kích hoạt rồi bấm Kích hoạt.', 'Xem lại thông tin bản quyền ở Cài đặt → Bản quyền. Key có hạn dùng sẽ báo trước 15 ngày.'],
      ['5. Mở lại lần sau', 'Chỉ cần bấm biểu tượng. Nếu phần mềm đang chạy sẵn thì chỉ mở lại trình duyệt, không chạy bản thứ hai.', 'Cài lại Windows thì mã máy đổi: xin key mới, dữ liệu trong DuLieu không ảnh hưởng.'],
    ] },
    { h: 'B. Quy trình làm việc hằng ngày (khuyến nghị)' },
    { bang: { dau: ['Khi nào', 'Làm gì', 'Mở ở đâu'], dong: [
      ['Làm một lần khi bắt đầu', 'Thêm Công trình, thêm nhà cung cấp / đối tượng (NCC, thợ, chủ nhà), kiểm tra Vật tư và Hạng mục.', 'Menu Danh mục (xem sheet 7)'],
      ['Mỗi chuyến hàng / hóa đơn mua', 'Nhập Phiếu nhập chi phí: Ngày, NCC, rồi từng dòng Vật tư × Số lượng × Đơn giá.', 'Phím F2 (sheet 4)'],
      ['Mỗi lần thu hoặc trả tiền', 'Ghi phiếu thu / phiếu chi. Nhớ chọn ĐÚNG NCC và Công trình để công nợ tự trừ.', 'Phím F3 (sheet 3)'],
      ['Khi cần in', 'In Phiếu thu / chi 2 liên trên 1 tờ A4; in Biên bản đối chiếu công nợ gửi nhà cung cấp.', 'Phiếu thu / chi (sheet 3), Sổ chi tiết NCC (sheet 5)'],
      ['Xem tình hình', 'Tổng quan, Công nợ NCC, Chi phí theo nhóm, Tổng hợp chi phí, Phân tích.', 'Sheet 2, 5, 6'],
      ['Cuối ngày / cuối tuần', 'Xem mục Cần xử lý, Kiểm quỹ; tải bản sao lưu đầy đủ (.zip) cất ra USB hoặc Google Drive.', 'Kiểm soát, Cài đặt (sheet 8, 9)'],
    ] } },
    { luuY: 'Quy ước công nợ xuyên suốt phần mềm: DƯ CÓ = mình còn phải trả nhà cung cấp. DƯ NỢ = mình đã ứng trước / trả dư. Công nợ không bao giờ hiện số âm.' },
  ] });

SHEETS.push({
  ten: '2. Tổng quan', tieuDe: 'Tổng quan và khung màn hình chung',
  mota: 'Màn hình đầu tiên khi mở phần mềm. Cho biết tiền quỹ, thu chi, chi phí từng công trình so với ngân sách và những việc cần chú ý.',
  khoi: [
    { anh: '01-tong-quan', chuThich: 'Hình 2.1: Màn hình Tổng quan' },
    { h: 'A. Các vùng trên màn hình Tổng quan' },
    { bang: { dau: ['Vùng', 'Cho bạn biết', 'Cách dùng'], dong: [
      ['Đẳng thức tồn quỹ (4 ô trên cùng)', 'Tồn quỹ đầu số + Tổng thu − Tổng chi = Tồn quỹ hiện tại, theo kỳ đang chọn.', 'Đổi kỳ bằng thanh Tháng / Quý / Năm / Khoảng ngày / Toàn bộ phía trên.'],
      ['Thu, chi trong ngày', 'Biểu đồ cột thu (xanh) và chi (vàng) theo từng ngày.', 'Rê chuột lên cột để xem thu, chi và tồn quỹ từng ngày. Nút "Mở sổ quỹ" đi tới Sổ quỹ.'],
      ['Chi phí công trình', 'Tổng chi phí, chia theo Vật tư / Nhân công / Dịch vụ-Phí và Dư Có (còn phải trả NCC).', 'Nút "Mở" đi tới Tổng hợp chi phí.'],
      ['Chi phí theo công trình', 'Mỗi công trình: Ngân sách, Đã chi, Còn lại, Tình trạng (Trong ngân sách / Vượt).', 'Bấm một dòng để mở sổ chi phí của công trình đó.'],
      ['Cần chú ý hôm nay', 'Số việc cần xử lý (cảnh báo bất thường, công nợ cần xem lại…).', 'Bấm "Mở Kiểm soát" để đi thẳng tới nơi xử lý.'],
      ['Ghi gần đây', 'Các dòng thu chi vừa ghi.', 'Bấm "Mở sổ" để xem toàn bộ.'],
    ] } },
    { h: 'B. Khung chung (giống nhau ở mọi màn hình)' },
    { bang: { dau: ['Thành phần', 'Làm gì', 'Phím tắt'], dong: [
      ['Menu bên trái', 'Chia theo trình tự công việc: Nhập liệu · Sổ sách · Công nợ · Báo cáo · Danh mục · Hệ thống. Cuối menu hiện tồn quỹ hiện tại.', 'Ctrl B: thu gọn / mở rộng menu'],
      ['Ô Công trình (thanh trên)', 'Chọn một công trình thì sổ chi phí, báo cáo và công nợ chỉ hiện công trình đó. Chọn "Tất cả công trình" để bỏ lọc.', ''],
      ['Ô Tìm toàn cục', 'Gõ số phiếu, tên NCC, vật tư, nội dung hoặc số tiền (ví dụ 45tr) để tìm trong toàn bộ sổ.', 'Ctrl K'],
      ['Nhập phiếu chi phí', 'Mở trang nhập phiếu mua vật tư, dịch vụ.', 'F2'],
      ['Ghi thu / chi', 'Mở trang ghi phiếu thu, phiếu chi.', 'F3 hoặc Alt N'],
      ['Chọn kỳ', 'Tháng | Quý | Năm | Khoảng ngày | Toàn bộ; mũi tên ‹ › sang kỳ trước / sau.', ''],
      ['Mật độ bảng Gọn / Thoáng', 'Đổi độ cao dòng của bảng; nhớ theo từng máy. Dòng tổng luôn ở đáy bảng.', ''],
      ['Nút trên mỗi dòng', 'Thứ tự cố định: Xem → Sửa → Nhân bản → In → Xóa (xóa màu đỏ, vào Thùng rác, khôi phục được).', 'Enter: mở/sửa · Ctrl D: nhân bản · Delete: xóa · Ctrl P: in'],
    ] } },
    { anh: '24-tim-kiem', chuThich: 'Hình 2.2: Tìm nhanh trong toàn bộ sổ (Ctrl K)' },
    { luuY: 'Phần mềm KHÔNG tự nhớ nhà cung cấp và công trình của phiếu trước: mỗi phiếu mới và mỗi dòng mới luôn để trống để bạn tự chọn, tránh ghi nhầm.' },
  ] });

SHEETS.push({
  ten: '3. Ghi thu chi', tieuDe: 'Sổ quỹ: ghi thu, ghi chi, in phiếu, đánh số chứng từ',
  mota: 'Dùng cho tiền mặt / chuyển khoản thực thu, thực chi. Công nợ nhà cung cấp tự trừ khi bạn ghi phiếu chi đúng NCC và đúng công trình.',
  khoi: [
    { h: 'A. Ghi phiếu thu / phiếu chi (phím F3)' },
    { anh: '02-ghi-thu-chi', chuThich: 'Hình 3.1: Trang Ghi thu / chi' },
    { buoc: [
      ['1. Mở trang', 'Bấm nút "Ghi thu / chi" (hoặc F3). Hủy hoặc Esc để quay lại màn hình trước.', 'Ô Ngày luôn mặc định là HÔM NAY.'],
      ['2. Chọn loại', 'Chọn Chi tiền / Thu tiền / Thu và chi cùng lúc.', 'Loại thứ ba dùng cho khoản "đã thanh toán trước, thực tế không có thu".'],
      ['3. Ngày chứng từ', 'Gõ 29/9 (tự hiểu năm nay), 29/09/2026 hoặc 290926. Phím ↑ ↓ tăng giảm 1 ngày.', ''],
      ['4. Số phiếu', 'Số tự đánh (ví dụ PC004/11). Ô chọn cạnh số phiếu đổi giữa Phiếu chi (tiền mặt) và Ủy nhiệm chi (chuyển khoản). Muốn dùng số khác: bấm vào ô và gõ; "Số mới" quay lại số tự đánh.', 'Nhiều dòng dùng chung một số phiếu sẽ được gộp khi in.'],
      ['5. Nhà cung cấp, đối tượng *', 'Gõ mã HOẶC tên rồi chọn trong danh sách gợi ý. Chưa có thì bấm "thêm mới" ngay trong form. Người nộp quỹ, thợ, chủ nhà cũng thêm vào danh mục này.', 'Bắt buộc. Chọn NCC có chi phí sẽ hiện công nợ còn lại và nút "Điền số này".'],
      ['6. Các dòng của phiếu', 'Mỗi dòng: Nội dung, Công trình *, Mã vật tư (không bắt buộc), Số tiền. Bấm "Thêm dòng" để chia một khoản cho nhiều công trình.', 'Ví dụ chi cho ông A 100 triệu nhưng tính cho 5 công trình: chọn ông A, thêm 5 dòng, mỗi dòng một công trình.'],
      ['7. Số tiền', 'Gõ 1.250.000 · 1250000 · 50tr · 1,5tr · 300k · hoặc phép tính 58000+11000. Bên dưới hiện số tiền bằng chữ để đối chiếu.', 'Không dùng cách ghi dính như 2tr5; hãy viết 2,5tr.'],
      ['8. Ghi sổ', 'Bấm "Ghi sổ" (hoặc Ctrl + Enter). "Ghi sổ và ghi tiếp" ghi xong mở ngay một phiếu mới TRỐNG HOÀN TOÀN. "Lưu nháp" để ghi dở dang.', 'Thiếu / sai ô nào, lời nhắc hiện ngay dưới ô đó và con trỏ nhảy tới ô.'],
    ] },
    { luuY: 'Cảnh báo NCC – công trình: nếu NCC chưa có chi phí ở công trình bạn chọn, dòng hiện chữ vàng và khi Ghi sổ phần mềm hỏi lại (Xem lại / Vẫn ghi). Không chặn, vì có thể là tạm ứng trước khi có hóa đơn.' },
    { h: 'B. Sổ quỹ thu chi' },
    { anh: '03-so-quy', chuThich: 'Hình 3.2: Sổ quỹ thu chi' },
    { bang: { dau: ['Chức năng', 'Cách làm', 'Lưu ý'], dong: [
      ['Xem sổ và tồn quỹ', 'Mỗi dòng một khoản thu hoặc chi; cột tồn quỹ tự tính lũy kế.', 'Trong cùng một ngày, phiếu thu xếp trước phiếu chi (phòng khi thu được nhập muộn).'],
      ['Lọc', 'Theo kỳ, công trình, NCC, thu / chi, trạng thái (Nháp), tìm chữ hoặc số tiền.', 'Ô lọc là ô gõ tìm: gõ vài chữ của mã hoặc tên rồi chọn gợi ý.'],
      ['Sửa / nhân bản / xóa', 'Bấm đúp vào dòng để sửa; nút Nhân bản (Ctrl D) luôn hỏi trước và chưa lưu gì; Xóa vào Thùng rác.', 'Tháng đã khóa sổ: nút sửa / xóa thành ổ khóa.'],
      ['Chọn nhiều dòng', 'Tích ô đầu dòng, rồi "Ghi sổ các dòng nháp" hoặc "Xóa" cùng lúc.', ''],
      ['Sửa cả phiếu nhiều dòng', 'Mở một dòng của phiếu, bấm liên kết "Sửa cả phiếu (N dòng)".', 'Dòng bỏ khỏi phiếu vào Thùng rác.'],
    ] } },
    { h: 'C. In phiếu thu / phiếu chi' },
    { anh: '04-phieu-thu-chi', chuThich: 'Hình 3.3: Phiếu thu / chi, xem trước 2 liên trên 1 tờ A4' },
    { buoc: [
      ['1. Chọn phiếu', 'Vào Sổ sách → Phiếu thu / chi, chọn phiếu ở danh sách bên trái (hoặc bấm số phiếu trong sổ).', 'Các dòng cùng số phiếu được gộp thành 1 phiếu. PT = phiếu thu, PC = phiếu chi.'],
      ['2. Kiểm tra bản xem trước', 'Giữa màn hình là phiếu 2 liên trên 1 tờ A4 dọc: Liên 1 (lưu) và Liên 2 (giao khách) có đường cắt.', ''],
      ['3. Sửa nội dung in', 'Cột bên phải: ngày in, người nộp / nhận, địa chỉ, lý do, hình thức, số chứng từ kèm theo. Để trống thì tự lấy từ sổ. Bấm "Lưu cho phiếu này" để ghi nhớ; "Về tự động" để bỏ chỉnh sửa.', 'Tên Giám đốc, Thủ quỹ in dưới chữ ký đặt ở Cài đặt.'],
      ['4. In', 'Bấm "In phiếu 2 liên" (Ctrl P).', ''],
    ] },
    { h: 'D. Đánh số chứng từ' },
    { anh: '22-danh-so', chuThich: 'Hình 3.4: Trang Đánh số chứng từ' },
    { bang: { dau: ['Mục', 'Giải thích', 'Ví dụ'], dong: [
      ['Số chứng từ', 'Tiền tố + số thứ tự (đệm 0 cho đủ độ dài) + hậu tố.', 'PC + 045 + /09 = PC045/09'],
      ['5 loại chứng từ', 'Phiếu thu (PT), Phiếu chi (PC), Ủy nhiệm chi (UNC), Mua vật tư dịch vụ (MH - số phiếu nhập chi phí), Biên bản đối chiếu (ĐC-).', ''],
      ['Hậu tố theo ngày', 'MM = tháng, YYYY / YY = năm, DD = ngày, NCC = mã nhà cung cấp. Có MM thì mỗi tháng số chạy lại từ 1; chỉ có năm thì mỗi năm chạy lại.', 'Biên bản đối chiếu mặc định: ĐC-09/2026-XT'],
      ['Số tiếp theo', 'Mặc định = số lớn nhất đã dùng trong kỳ + 1. Muốn bắt đầu từ số lớn hơn (nối tiếp sổ giấy), bấm biểu tượng bút ở dòng đó và sửa ô "Số tiếp theo".', 'Không được nhỏ hơn số đã dùng.'],
      ['Quy tắc', 'Phiếu thu phải bắt đầu bằng PT, các loại khác thì không; mỗi loại một tiền tố riêng; hậu tố của loại có số thứ tự phải bắt đầu bằng / hoặc -.', 'Đổi cách đánh số không sửa số của phiếu đã ghi.'],
    ] } },
  ] });

SHEETS.push({
  ten: '4. Chi phí công trình', tieuDe: 'Chi phí công trình: Phiếu nhập chi phí, Sổ chi phí, nhập từ Excel',
  mota: 'Mỗi lần mua hàng / thuê dịch vụ cho công trình, bạn nhập một phiếu nhập chi phí. Hệ thống tự tính thành tiền, tổng hợp theo nhóm và công nợ nhà cung cấp.',
  khoi: [
    { h: 'A. Phiếu nhập chi phí (phím F2)' },
    { anh: '05-nhap-chi-phi', chuThich: 'Hình 4.1: Trang Phiếu nhập chi phí' },
    { buoc: [
      ['1. Đầu phiếu', 'Chọn Ngày (mặc định hôm nay), Nhà cung cấp *, Số phiếu (tự đánh, ví dụ MH0005/11; muốn dùng số phiếu giao hàng thì gõ đè).', 'Công trình và Nhà / khu ghi ở TỪNG DÒNG, không ghi ở đầu phiếu.'],
      ['2. Công trình', 'Ở mỗi dòng gõ mã hoặc tên công trình. Một NCC giao hàng cho nhiều công trình trong cùng một chuyến thì mỗi dòng một công trình.', 'Dòng mới luôn để trống, không chép từ dòng trên.'],
      ['3. Mã vật tư', 'Gõ mã hoặc đúng tên vật tư. Tên vật tư, ĐVT và cột "Nhóm › Hạng mục" tự hiện.', 'Mỗi dòng phải có mã vật tư (trừ khoản nhân công / phí: để trống Mã VT và ghi Diễn giải).'],
      ['4. Số lượng × Đơn giá', 'Gõ Số lượng (2,5 · 1.000 · 10+5 · 3*2,5) và Đơn giá (1.250.000 · 50tr · 300k). Thành tiền tự tính; tổng phiếu và số tiền bằng chữ hiện cuối bảng.', 'Đơn giá tự điền giá lần mua gần nhất (chữ xanh nghiêng), gõ đè để đổi.'],
      ['5. Chỉ biết tổng tiền (theo khoản)', 'Nhân công, phí, hóa đơn bán lẻ: để trống Số lượng và Đơn giá, gõ thẳng vào ô Thành tiền, ghi nội dung ở Diễn giải.', 'Dòng theo khoản không tính vào thống kê và gợi ý đơn giá.'],
      ['6. Đính kèm chứng từ', 'Bấm "Đính kèm ảnh / tài liệu" hoặc dán ảnh (Ctrl + V) / kéo thả file vào khung. Ảnh JPG, PNG, WEBP, PDF, Word, Excel, tối đa 10 MB mỗi file.', 'File được tải lên khi bấm Ghi phiếu.'],
      ['7. Ghi', 'Bấm "Ghi vào sổ chi phí" (Ctrl + Enter) hoặc "Lưu nháp" (Ctrl S). Các thao tác khác: Thêm dòng, Nhân bản dòng (Ctrl D), Xóa trắng các dòng.', 'Gõ vào dòng cuối là tự thêm dòng mới. Enter sang ô kế tiếp, ↑ ↓ đổi dòng, Ctrl + Delete xóa dòng.'],
    ] },
    { bang: { dau: ['Phần mềm báo', 'Nghĩa là', 'Cách xử lý'], dong: [
      ['Ô báo đỏ / dòng tô đỏ', 'Lỗi: thiếu ngày / công trình / NCC, mã không có trong danh mục, số lượng ≤ 0, đơn giá âm…', 'Sửa rồi ghi lại. Mã chưa có: bấm nút "Thêm" ngay trong phiếu.'],
      ['Ô đơn giá màu vàng', 'Đơn giá lệch quá nhiều so với lần mua gần nhất (cao hơn 1,5 lần hoặc thấp hơn 2/3).', 'Chỉ nhắc kiểm tra (hay do gõ thừa / thiếu số 0). Vẫn lưu được.'],
    ] } },
    { p: 'Cuối trang có danh sách "Phiếu đã nhập": tìm kiếm, sửa, nhân bản, in, xóa cả phiếu. Phiếu đang nhập dở được giữ lại nếu bạn lỡ chuyển màn hình; phiếu MỚI chưa lưu sẽ bị bỏ khi rời trang hoặc tải lại.' },
    { h: 'B. Sổ chi phí' },
    { anh: '06-so-chi-phi', chuThich: 'Hình 4.2: Sổ chi phí' },
    { bang: { dau: ['Chức năng', 'Cách làm', 'Lưu ý'], dong: [
      ['Lọc', 'Theo kỳ, công trình, nhà, nhóm, hạng mục, loại chi phí, NCC, vật tư; tìm chữ hoặc số tiền.', 'Ô đang lọc đổi màu, có nút "Xóa lọc".'],
      ['Sửa trực tiếp trong bảng', 'Bấm đúp vào ô (Diễn giải, Số lượng, Đơn giá, Thành tiền, Vật tư, NCC…). Tab lưu và sang ô kế tiếp, Enter lưu và đóng, Esc bỏ.', 'Xóa trống Số lượng hoặc Đơn giá thì dòng thành "theo khoản".'],
      ['Nút cuối dòng', 'Bút chì (sửa đủ cột), Nhân bản, Xóa, và nút mở cả phiếu nhập chứa dòng đó.', 'Đổi ngày / công trình / NCC / số phiếu của riêng một dòng thì dòng đó tự tách thành phiếu riêng.'],
      ['Tổng', 'Đầu bảng và cuối bảng có tổng và tổng theo từng loại chi phí.', ''],
    ] } },
    { h: 'C. Nhập dữ liệu từ file Excel' },
    { anh: '23-nhap-excel', chuThich: 'Hình 4.3: Nhập từ Excel' },
    { buoc: [
      ['1. Chọn file', 'Menu Nhập liệu → Nhập từ Excel, chọn file Excel theo mẫu cũ hoặc file xuất từ chính phần mềm.', 'Phần mềm tự nhận ra file sổ thu chi hay file chi phí công trình.'],
      ['2. Xem trước', 'Phần mềm cho xem số dòng, tổng thu / chi và các lưu ý TRƯỚC khi ghi.', ''],
      ['3. Chọn cách nhập', 'Với file sổ thu chi: "Thay thế toàn bộ" (thay phần sổ thu chi) hoặc "Gộp thêm" (chỉ thêm dòng chưa có).', 'Phần mềm tự sao lưu dữ liệu hiện tại trước khi nhập.'],
    ] },
  ] });

SHEETS.push({
  ten: '5. Công nợ NCC', tieuDe: 'Công nợ nhà cung cấp',
  mota: 'Công nợ = chi phí đã nhập (phiếu nhập chi phí) − tiền đã trả (phiếu chi trong sổ quỹ, khoản trả ngoài quỹ) + số dư đầu kỳ. Số liệu luôn tự tính lại, không phải nhập riêng.',
  khoi: [
    { luuY: 'DƯ CÓ = mình còn phải trả NCC. DƯ NỢ = mình đã ứng trước / trả dư. Nhãn: "Còn nợ" (bình thường), "Ứng dư" (vàng nâu), "Đã tất toán" (xanh lá). Muốn công nợ đúng: phiếu chi phải chọn đúng Mã NCC và Công trình.' },
    { h: 'A. Công nợ NCC theo kỳ' },
    { anh: '07-cong-no-ncc', chuThich: 'Hình 5.1: Công nợ NCC theo kỳ' },
    { bang: { dau: ['Cột / nút', 'Ý nghĩa', 'Cách dùng'], dong: [
      ['Số dư đầu kỳ', 'Số còn nợ / ứng dư chuyển sang từ trước kỳ đang chọn.', 'Chọn kỳ ở thanh phía trên.'],
      ['Phát sinh', 'Chi phí mới nhập trong kỳ.', ''],
      ['Thanh toán', 'Tiền đã trả NCC trong kỳ.', ''],
      ['Số dư cuối kỳ', 'Đầu kỳ + Phát sinh − Thanh toán, tách thành Dư Nợ | Dư Có.', ''],
      ['Nhãn Tất cả / Còn nợ / Ứng dư / Đã tất toán', 'Lọc nhanh theo tình trạng.', 'Bấm một dòng để mở hàng thao tác: Trả tiền, Sổ chi tiết…'],
      ['Xuất Excel', 'Xuất bảng công nợ theo bộ lọc đang chọn.', ''],
    ] } },
    { h: 'B. Công nợ theo công trình' },
    { anh: '08-cong-no-cong-trinh', chuThich: 'Hình 5.2: Công nợ theo công trình' },
    { p: 'Cho biết công trình nào còn nợ nhà cung cấp nào, bao nhiêu. Có hai cách xem: danh sách gom theo công trình (bung / thu gọn từng công trình) hoặc "Bảng chéo NCC × công trình". Mỗi dòng có nút Trả tiền và Sổ chi tiết. Bảng đối chiếu cho biết vì sao con số theo công trình có thể khác con số theo NCC (một NCC nợ ở công trình này nhưng đã ứng ở công trình khác).' },
    { h: 'C. Sổ chi tiết NCC' },
    { anh: '09-so-chi-tiet-ncc', chuThich: 'Hình 5.3: Sổ chi tiết của một nhà cung cấp' },
    { bang: { dau: ['Thành phần', 'Ý nghĩa', 'Cách dùng'], dong: [
      ['Số dư đầu kỳ', 'Số dư của NCC đó tại đầu kỳ.', ''],
      ['Từng chứng từ', 'Mỗi phiếu nhập một dòng (bấm để bung các dòng hàng); khoản chi sổ quỹ và khoản trả ngoài quỹ nền xanh nhạt. Cột số dư lũy kế có chữ Có / Nợ.', ''],
      ['Số dư cuối kỳ theo công trình', 'NCC còn nợ / đã ứng bao nhiêu ở từng công trình.', 'Bấm một dòng để lọc theo công trình. "Ẩn công trình đã tất toán" bật mặc định.'],
      ['Biên bản đối chiếu', 'Nút in Biên bản đối chiếu công nợ A4 dọc, đen trắng: đầu đơn vị, Bên A / Bên B, bảng đầu kỳ + phát sinh − thanh toán = cuối kỳ, bằng chữ, bảng kê chứng từ, chỗ ký.', 'Xem trước rồi bấm "In biên bản". Số biên bản tự đánh theo trang Đánh số chứng từ.'],
    ] } },
    { h: 'D. Số dư đầu kỳ NCC' },
    { anh: '10-so-du-dau-ky', chuThich: 'Hình 5.4: Số dư đầu kỳ NCC' },
    { p: 'Dùng khi bạn bắt đầu dùng phần mềm giữa chừng và đã có sẵn công nợ từ trước. Bấm thêm, chọn Ngày, NCC, Công trình, Số tiền: số DƯƠNG = mình đang nợ NCC; số ÂM = NCC đang giữ tiền ứng trước của mình. Số dư đầu kỳ cộng vào công nợ ở mọi màn hình công nợ và báo cáo.' },
    { p: 'Khoản trả NCC từ nguồn tiền khác (ngoài quỹ tiền mặt, ví dụ chủ đầu tư trả thẳng) ghi bằng chức năng "Trả ngoài quỹ": tính vào "đã trả" của công nợ nhưng không làm thay đổi tồn quỹ.' },
  ] });

SHEETS.push({
  ten: '6. Báo cáo', tieuDe: 'Báo cáo: Phân tích, Chi phí theo nhóm, Tổng hợp, Giá vật tư',
  mota: 'Tất cả báo cáo tính từ cùng một nguồn dữ liệu, nên con số luôn khớp với sổ và công nợ. Hầu hết báo cáo có nút In và Xuất Excel.',
  khoi: [
    { h: 'A. Phân tích' },
    { anh: '11-phan-tich', chuThich: 'Hình 6.1: Phân tích (pivot, biểu đồ, tuổi nợ)' },
    { bang: { dau: ['Chức năng', 'Cách dùng', 'Ghi chú'], dong: [
      ['Báo cáo đã lưu', 'Các tab phía trên (Chi phí theo tháng, Tuổi nợ NCC, Công nợ theo tháng, Chi phí nhóm × công trình, Giá vật tư theo NCC, Thu chi theo tháng). "Báo cáo mới" để tạo thêm.', '"Lưu báo cáo" ghi lại cách chọn hiện tại.'],
      ['Chỉ số / Hàng / Cột / Màu theo', 'Chọn chỉ số muốn xem và chia theo chiều nào (công trình, NCC, nhóm, hạng mục, vật tư, loại, tháng, quý, năm).', 'Nhóm quá nhỏ được gộp vào mục "Khác".'],
      ['Bộ lọc', 'Loại chi phí, nhóm, hạng mục, vật tư, nhà / khu, NCC, loại NCC, tìm chữ.', ''],
      ['Biểu đồ Bảng / Cột / Đường', 'Đổi cách hiển thị. Bấm một cột để mở Sổ chi phí của đúng phần đó.', ''],
      ['Tuổi nợ NCC', 'Phân loại khoản còn nợ theo thời gian nợ.', ''],
      ['Xuất dữ liệu cho BI', 'Xuất toàn bộ bảng dữ liệu phẳng (Excel hoặc CSV) để dùng với Power BI / Excel.', ''],
    ] } },
    { h: 'B. Chi phí theo nhóm' },
    { anh: '12-chi-phi-theo-nhom', chuThich: 'Hình 6.2: Chi phí theo nhóm' },
    { p: 'Nhóm → Hạng mục → từng dòng chi phí. Chọn mức 1 (chỉ tổng nhóm), 2 (thêm cộng hạng mục) hoặc 3 (toàn bộ chi tiết); bấm vào dòng nhóm / hạng mục để bung hoặc thu gọn; "Bung hết / Thu gọn" cho toàn bảng; nút "Xem trong sổ" mở Sổ chi phí của đúng nhóm / hạng mục đó.' },
    { h: 'C. Tổng hợp chi phí' },
    { anh: '13-tong-hop-chi-phi', chuThich: 'Hình 6.3: Tổng hợp chi phí' },
    { p: 'Tổng chi phí; chia theo Vật tư / Nhân công / Dịch vụ-Phí; Đã trả và Còn nợ NCC; bảng Nhóm → Hạng mục bung / thu gọn; chi phí theo tháng và lũy kế. Chọn công trình ở thanh trên cùng để xem riêng từng công trình.' },
    { h: 'D. Giá vật tư' },
    { anh: '14-gia-vat-tu', chuThich: 'Hình 6.4: Giá vật tư' },
    { p: 'Lịch sử đơn giá từng vật tư theo từng nhà cung cấp: giá thấp nhất, cao nhất, gần nhất và biểu đồ biến động. Mỗi dòng có nút mở phiếu nhập, xem trong Sổ chi phí, sửa đơn giá. Giúp so sánh giá giữa các NCC trước khi đặt hàng.' },
  ] });

SHEETS.push({
  ten: '7. Danh mục', tieuDe: 'Danh mục: Công trình, NCC, Vật tư, Hạng mục, Gộp mã',
  mota: 'Danh mục là nền của mọi sổ và báo cáo. Sổ chỉ lưu MÃ; tên, nhóm, đơn vị luôn tra từ danh mục, nên đổi tên ở danh mục là mọi báo cáo đổi theo.',
  khoi: [
    { h: 'A. Công trình, nhà / lô' },
    { anh: '15-cong-trinh', chuThich: 'Hình 7.1: Danh mục Công trình' },
    { anh: '16-them-cong-trinh', chuThich: 'Hình 7.2: Thêm công trình' },
    { bang: { dau: ['Mục', 'Cách làm', 'Lưu ý'], dong: [
      ['Thêm công trình', 'Bấm "Thêm công trình": nhập Mã công trình *, Tên *, Trạng thái, Ngân sách dự kiến, Ghi chú, Ngày khởi công, Địa chỉ.', 'Khoản chung / văn phòng cũng tạo một công trình chung (ví dụ VP).'],
      ['Xem', 'Mỗi dòng cho biết ngân sách, đã chi, số dòng chi phí. Các nút cuối dòng: Sổ chi phí, Sổ quỹ, Sửa, Xóa.', ''],
      ['Sửa mã', 'Đổi mã công trình thì tự cập nhật ở mọi dòng sổ.', ''],
      ['Xóa', 'Công trình đã có dòng thì nút Xóa bị mờ; hãy dùng Gộp mã.', 'Xóa nhiều dòng: tích ô đầu dòng rồi "Xóa N" (chỉ xóa mã chưa dùng).'],
      ['Nhà / khu', 'Vào Vật tư, hạng mục → tab "Nhà / khu": thêm các nhà của công trình, kể cả mục "Dùng chung cả công trình".', 'Nhà phải thuộc đúng công trình được chọn.'],
    ] } },
    { h: 'B. Nhà cung cấp, đối tượng' },
    { anh: '17-ncc', chuThich: 'Hình 7.3: Danh mục NCC, đối tượng' },
    { anh: '17b-them-ncc', chuThich: 'Hình 7.4: Thêm nhà cung cấp' },
    { p: 'Gồm nhà cung cấp, đội thợ, chủ nhà, người nộp quỹ, nhân viên… Nhập mã, tên, loại (Vật tư / Nhân công…), số điện thoại, địa chỉ (tự in lên phiếu). Nút "Sổ chi tiết công nợ" ở mỗi dòng mở thẳng sổ chi tiết của NCC đó.' },
    { h: 'C. Vật tư, hạng mục, nhóm chi phí' },
    { anh: '18-vat-tu-hang-muc', chuThich: 'Hình 7.5: Danh mục chi phí (cây Nhóm → Hạng mục và bảng Vật tư)' },
    { bang: { dau: ['Mục', 'Cách làm', 'Lưu ý'], dong: [
      ['Cây "Khoản mục chi phí"', 'Bên trái: Nhóm chi phí → Hạng mục. Bấm một nhóm / hạng mục để lọc bảng vật tư bên phải. Các nút chân cây: + Hạng mục, + Nhóm, Sửa, Gộp, Xóa.', 'Mỗi hạng mục có "Loại chi phí" (Vật tư / Nhân công / Dịch vụ-Phí).'],
      ['Thêm vật tư', 'Bấm "Thêm vật tư": Mã, Tên, ĐVT, và BẮT BUỘC chọn Hạng mục.', 'Một vật tư chỉ thuộc MỘT hạng mục, nên không bao giờ nằm ở hai nhóm.'],
      ['Cột "Giá thường"', 'Đơn giá bình quân các lần mua; "Đang dùng" là số dòng chi phí đã dùng vật tư.', 'Biểu tượng đường cong mở lịch sử giá.'],
      ['Đổi hạng mục của vật tư', 'Sửa vật tư và chọn hạng mục mới: các dòng chi phí cũ (ngoài tháng đã khóa sổ) chuyển theo.', ''],
    ] } },
    { h: 'D. Gộp mã trùng' },
    { anh: '19-gop-ma', chuThich: 'Hình 7.6: Gộp mã' },
    { buoc: [
      ['1. Khi nào dùng', 'Hai mã thực ra là một (nhập trùng, đổi tên…): công trình, NCC, vật tư, hạng mục, nhà / khu.', 'Phần mềm GỢI Ý mã nghi trùng nhưng không bao giờ tự gộp.'],
      ['2. Gộp', 'Chọn các mã cần gộp ở màn hình danh mục (tích ô đầu dòng → "Gộp mã N"), chọn mã đích rồi xác nhận.', 'Chỉ đổi mã, không đổi số tiền. Tự sao lưu trước khi gộp.'],
      ['3. Bí danh', 'Mã cũ vẫn gõ được: phần mềm tự hiểu là mã đích. Nhập Excel bằng mã cũ cũng được đổi sang mã đích.', ''],
      ['4. Hoàn tác', 'Ở màn hình Gộp mã có lịch sử; mỗi lần gộp bấm "Hoàn tác" được nếu chưa có thay đổi nào chạm tới các mã đó.', 'Có thêm chức năng "Tách mã hạng mục" để chuyển một nhóm dòng sang hạng mục khác.'],
    ] },
  ] });

SHEETS.push({
  ten: '8. Kiểm soát sổ sách', tieuDe: 'Kiểm soát sổ sách: cảnh báo, kiểm quỹ, khóa sổ, nhật ký, thùng rác',
  mota: 'Giúp số liệu luôn đúng và mọi thay đổi đều truy vết được. Con số màu vàng trên menu "Kiểm soát" là số việc cần xử lý.',
  khoi: [
    { h: 'A. Cần xử lý (cảnh báo bất thường)' },
    { anh: '20-kiem-soat', chuThich: 'Hình 8.1: Kiểm soát: Cần xử lý' },
    { p: 'Phần mềm tự rà các dấu hiệu sai sót thường gặp: dòng trùng, đơn giá lệch, nhập ngày lạ, vật tư thiếu, phiếu nháp để quá lâu, khoản chi lớn thiếu NCC / công trình, tồn quỹ âm cuối ngày, công nợ trả dư hoặc nợ quá lâu, hạng mục không khớp vật tư… Bấm "Mở để sửa" để tới đúng dòng. Trường hợp đúng thật thì bấm "Bỏ qua": có lưu nhật ký và không hỏi lại. Các ngưỡng (giá lệch %, nháp để quá ngày, nợ quá ngày, khoản chi lớn từ…) sửa ở đầu trang rồi bấm "Lưu ngưỡng".' },
    { h: 'B. Kiểm quỹ' },
    { anh: '20b-kiem-quy', chuThich: 'Hình 8.2: Kiểm quỹ' },
    { p: 'Đối chiếu tiền mặt thực tế với tồn quỹ trên sổ. Nhập số tờ theo từng mệnh giá (hoặc số thực tế), phần mềm so với tồn quỹ trong sổ và ghi biên bản kiểm quỹ kèm người kiểm, ghi chú. Chênh lệch được báo rõ để tìm nguyên nhân.' },
    { h: 'C. Khóa sổ theo tháng' },
    { anh: '20c-khoa-so', chuThich: 'Hình 8.3: Khóa sổ' },
    { p: 'Sau khi chốt số liệu một tháng, khóa tháng đó để không ai sửa hoặc xóa nhầm. Dòng thuộc tháng đã khóa không sửa được (nút sửa / xóa thành ổ khóa); nhập Excel cũng bỏ qua các tháng khóa. Mở khóa cần lý do và (khi bật đăng nhập) tài khoản Chủ.' },
    { h: 'D. Nhật ký thay đổi' },
    { anh: '20d-nhat-ky', chuThich: 'Hình 8.4: Nhật ký thay đổi' },
    { p: 'Mọi thêm / sửa / xóa / khôi phục / gộp mã / đổi cài đặt đều được ghi lại: ai làm, lúc nào, trước và sau thay đổi ra sao. Nhật ký chỉ ghi thêm, không xóa được và không bị mất khi khôi phục sao lưu. Điền "Người đang dùng máy này" ở Cài đặt để nhật ký ghi rõ tên.' },
    { h: 'E. Thùng rác' },
    { anh: '20e-thung-rac', chuThich: 'Hình 8.5: Thùng rác' },
    { p: 'Mọi thứ bị xóa đều vào Thùng rác chứ không mất ngay (kèm chứng từ đính kèm của dòng đó). Bấm "Khôi phục" để đưa lại; chỉ khi bấm "Xóa vĩnh viễn" hoặc dọn thùng rác (cần quyền Chủ) thì mới mất thật.' },
    { h: 'F. Phiếu nháp' },
    { p: 'Khi chưa chắc chắn, bấm "Lưu nháp" thay vì Ghi sổ. Phiếu nháp có viền đứt, KHÔNG tính vào tồn quỹ, công nợ và báo cáo. Khi đã chắc chắn, chọn các dòng nháp và bấm "Ghi sổ các dòng nháp".' },
  ] });

SHEETS.push({
  ten: '9. Cài đặt, sao lưu', tieuDe: 'Cài đặt, logo, sao lưu / khôi phục, đăng nhập và phân quyền',
  mota: 'Vào menu Hệ thống → Cài đặt, sao lưu.',
  khoi: [
    { h: 'A. Thông tin đơn vị và logo' },
    { anh: '21-cai-dat', chuThich: 'Hình 9.1: Cài đặt' },
    { bang: { dau: ['Mục', 'Cách làm', 'Lưu ý'], dong: [
      ['Thông tin in trên phiếu', 'Nhập Tên đơn vị, Địa chỉ, Giám đốc, Kế toán trưởng, Thủ quỹ, Người lập biểu, Hình thức thanh toán thường dùng, rồi bấm "Lưu thông tin".', 'In trên phiếu thu / chi, biên bản và file Excel. Phiếu thu / chi chỉ có chỗ ký Giám đốc, người nộp / nhận tiền và Thủ quỹ.'],
      ['Logo đơn vị', 'Bấm "Chọn ảnh logo…" và chọn ảnh PNG, JPG hoặc WEBP (tối đa 2 MB). "Dùng logo mặc định" để quay về logo gốc.', 'Nên dùng ảnh vuông, nền trắng hoặc trong suốt. Logo hiện ở đầu menu, màn hình đăng nhập / kích hoạt và tab trình duyệt. Bản sao lưu không kèm ảnh logo.'],
      ['Biểu tượng Desktop', 'Đổi file bieu-tuong.ico trong thư mục phần mềm rồi bấm lại TaoBieuTuongDesktop.bat.', 'Là file .ico (không phải PNG đổi đuôi).'],
      ['Người đang dùng máy này', 'Gõ tên để nhật ký ghi rõ người thao tác (khi chưa bật đăng nhập).', ''],
      ['Bản quyền', 'Xem cấp cho ai, hạn dùng, mã máy.', 'Chỉ hiện ở bản bàn giao.'],
    ] } },
    { h: 'B. Xuất Excel và sao lưu' },
    { anh: '21b-logo-sao-luu', chuThich: 'Hình 9.2: Xuất Excel, sao lưu và khôi phục' },
    { bang: { dau: ['Nút', 'Làm gì', 'Lưu ý'], dong: [
      ['Xuất toàn bộ sổ sách ra Excel', 'File đủ các sheet như file gốc, có biểu đồ, giữ nguyên công thức.', 'File tải về thư mục Downloads của trình duyệt.'],
      ['Xuất chi phí công trình ra Excel', 'Cấu trúc như file ChiPhi_CongTrinh (TONGHOP, NHATKYCHUNG, CHI_TIET_THEO_NHOM, CONGNO_NCC…).', 'Nhập lại được vào phần mềm.'],
      ['Tải bản sao lưu đầy đủ (.zip)', 'Toàn bộ dữ liệu, chứng từ đính kèm và nhật ký trong một file.', 'NÊN làm định kỳ và cất ra USB / Google Drive.'],
      ['Tải bản sao lưu chỉ dữ liệu (.db)', 'File nhỏ, không kèm ảnh chứng từ.', ''],
      ['Khôi phục từ file sao lưu', 'Thay toàn bộ dữ liệu bằng file .zip / .db / .json đã tải trước đó.', 'File hỏng thì báo lỗi và giữ nguyên dữ liệu. Phần mềm tự sao lưu dữ liệu hiện tại trước khi thay.'],
      ['Bản sao lưu tự động', 'Phần mềm tự sao lưu định kỳ khi đang làm việc và trước mỗi thao tác lớn (nhập Excel, khôi phục, xóa). Bấm "Khôi phục" ở dòng muốn quay lại; "Sao lưu ngay" để tạo thêm.', 'Giữ 60 bản mới nhất, nằm ở DuLieu\\backups.'],
    ] } },
    { luuY: 'Chuyển sang máy khác: TẮT phần mềm, chép cả thư mục phần mềm (có DuLieu) sang máy mới. Hoặc tải sao lưu đầy đủ (.zip) ở máy cũ và "Khôi phục từ file sao lưu" ở máy mới. Key gắn máy cũ thì cần xin key cho máy mới.' },
    { h: 'C. Bắt đầu sổ mới (xóa dữ liệu)' },
    { p: 'Ở cuối trang Cài đặt: "Xóa dữ liệu sổ thu chi" và "Xóa dữ liệu chi phí công trình" là hai phần độc lập. Dữ liệu cũ được sao lưu tự động ngay trước khi xóa. Chỉ làm khi thực sự muốn bắt đầu lại.' },
    { h: 'D. Đăng nhập và phân quyền (tùy chọn)' },
    { bang: { dau: ['Mục', 'Giải thích', 'Lưu ý'], dong: [
      ['Mặc định', 'TẮT: ai mở phần mềm trên máy này cũng dùng được mọi chức năng.', ''],
      ['Bật lên', 'Mỗi người có tài khoản riêng (menu Người dùng) và vai trò: Chủ (toàn quyền), Kế toán (nhập liệu, không xóa vĩnh viễn / khôi phục / đổi cài đặt), Chỉ xem (xem, lọc, in, xuất Excel).', 'Hết 30 phút không thao tác (có thể chỉnh) thì phải đăng nhập lại; dữ liệu đang gõ vẫn còn.'],
      ['Quên mật khẩu', 'Dùng mã khôi phục một lần / mã dự phòng của Chủ.', 'Hãy cất mã dự phòng ở nơi an toàn.'],
      ['Khóa màn hình', 'Ctrl L khi rời máy.', ''],
    ] } },
  ] });

SHEETS.push({
  ten: '10. Phím tắt', tieuDe: 'Phím tắt và mẹo nhập liệu nhanh',
  mota: 'Dùng bàn phím giúp nhập nhanh hơn nhiều so với chuột.',
  khoi: [
    { h: 'A. Phím tắt chung' },
    { bang: { dau: ['Phím', 'Tác dụng', 'Ở đâu'], dong: [
      ['F2', 'Mở Phiếu nhập chi phí', 'Mọi màn hình'],
      ['F3 hoặc Alt N', 'Mở Ghi thu / chi', 'Mọi màn hình'],
      ['Ctrl K', 'Tìm nhanh trong toàn bộ sổ', 'Mọi màn hình'],
      ['Ctrl B', 'Thu gọn / mở rộng menu trái', 'Mọi màn hình'],
      ['Ctrl L', 'Khóa màn hình (khi bật đăng nhập)', 'Mọi màn hình'],
      ['Ctrl Enter', 'Ghi phiếu', 'Trang Ghi thu / chi và Phiếu nhập chi phí'],
      ['Ctrl Shift Enter', 'Ghi sổ và ghi tiếp phiếu mới', 'Trang Ghi thu / chi'],
      ['Ctrl S', 'Lưu nháp', 'Phiếu nhập chi phí'],
      ['Ctrl D', 'Nhân bản dòng / phiếu (luôn hỏi trước)', 'Bảng dòng'],
      ['Ctrl P', 'In phiếu', 'Phiếu thu / chi'],
      ['Enter', 'Mở / sửa dòng đang chọn; sang ô kế tiếp khi nhập', 'Bảng, form nhập'],
      ['Delete', 'Xóa dòng đang chọn (vào Thùng rác)', 'Bảng'],
      ['Ctrl Delete', 'Xóa dòng đang nhập', 'Phiếu nhập chi phí'],
      ['Tab / Shift Tab', 'Sang ô kế tiếp / ô trước khi sửa trực tiếp', 'Sổ chi phí'],
      ['Esc', 'Đóng hộp thoại / hủy / quay lại', 'Mọi nơi'],
    ] } },
    { h: 'B. Cách gõ số và ngày' },
    { bang: { dau: ['Loại', 'Nhận được các kiểu', 'Ví dụ'], dong: [
      ['Số tiền', '1.250.000 · 1250000 · 50tr · 1,5tr · 300k · phép tính', '58000+11000 = 69.000'],
      ['Số lượng', '2,5 · 2.5 · 1.000 · phép tính + hoặc *', '10+5 = 15; 3*2,5 = 7,5'],
      ['Ngày', 'ngày/tháng (năm nay) · ngày/tháng/năm · 6 chữ số · ↑ ↓ ±1 ngày', '29/9 · 29/09/2026 · 290926'],
      ['Tìm số tiền', 'Ô Tìm (Ctrl K) hiểu cả 45tr', '45tr tìm ra 45.000.000'],
    ] } },
    { luuY: 'Không dùng cách ghi dính như 2tr5 hoặc 1tr250k (phần mềm không đoán ý). Hãy viết 2,5tr hoặc 1tr+250k.' },
  ] });

SHEETS.push({
  ten: '11. Xử lý sự cố', tieuDe: 'Xử lý sự cố thường gặp',
  mota: 'Dữ liệu được lưu sau từng thao tác, mỗi lần lưu là trọn vẹn hoặc không có gì; mất điện giữa chừng thì lần mở sau tự bỏ phần dở dang.',
  khoi: [
    { bang: { dau: ['Hiện tượng', 'Cách xử lý', 'Ghi chú'], dong: [
      ['Mở phần mềm hiện "Kích hoạt phần mềm"', 'Nhập key kích hoạt (KTCT1-…). Nếu báo "key cấp cho máy khác" hoặc "hết hạn", liên hệ nhà cung cấp để xin key mới.', 'Gửi kèm Mã máy hiển thị trên màn hình.'],
      ['Trình duyệt báo "Không kết nối được", hoặc đầu trang có dải đỏ "Mất kết nối với phần mềm"', 'Cửa sổ đen đã bị đóng: mở lại phần mềm bằng biểu tượng, rồi bấm "Thử lại". Nội dung đang gõ trong hộp thoại vẫn còn.', 'Phần mềm tự thử nối lại mỗi 5 giây.'],
      ['Báo "Không ghi được vào thư mục dữ liệu"', 'Thư mục phần mềm đang ở chỗ không ghi được (ví dụ Program Files). Chép cả thư mục ra D:\\KeToanCongTrinh hoặc Documents.', ''],
      ['Báo "Không lưu được dữ liệu… CHƯA được ghi"', 'Thao tác vừa rồi không được lưu, dữ liệu giữ như trước. Thường do ổ đĩa đầy hoặc file bị khóa: giải phóng ổ đĩa / đóng chương trình đang khóa file rồi làm lại.', ''],
      ['Báo "file dữ liệu đang bị một chương trình khác khóa"', 'Đóng chương trình đang mở ketoan.db (DB Browser, phần mềm mở ở cửa sổ khác, phần mềm sao lưu / diệt virus đang quét) rồi mở lại.', 'Không mở ketoan.db bằng chương trình khác khi phần mềm đang chạy.'],
      ['Windows chặn không cho chạy (SmartScreen / Smart App Control)', 'Bản bàn giao dùng node.exe có chữ ký số nên thường không bị chặn. Nếu vẫn báo, bấm "More info" → "Run anyway", hoặc liên hệ nhà cung cấp.', ''],
      ['Nhập nhầm / xóa nhầm', 'Xóa nhầm: vào Kiểm soát → Thùng rác → Khôi phục. Nhập nhầm cả loạt: Cài đặt → Bản sao lưu tự động → khôi phục bản trước thời điểm nhầm.', 'Mọi thao tác lớn đều có bản sao lưu tự động ngay trước đó.'],
      ['Sửa / xóa dòng thì hiện ổ khóa', 'Tháng đó đã khóa sổ. Mở khóa ở Kiểm soát → Khóa sổ (cần lý do, và tài khoản Chủ nếu bật đăng nhập).', ''],
      ['Công nợ NCC không khớp mong đợi', 'Kiểm tra phiếu chi đã chọn ĐÚNG Mã NCC và Công trình chưa; xem mục "Công nợ nhà cung cấp cần xem lại" ở Kiểm soát → Cần xử lý.', 'Sổ chi tiết NCC liệt kê từng chứng từ để đối chiếu.'],
      ['Quên mật khẩu (khi bật đăng nhập)', 'Chọn "Quên mật khẩu?" ở màn hình đăng nhập và dùng mã khôi phục / mã dự phòng của Chủ.', ''],
    ] } },
    { luuY: 'Nên tải bản sao lưu đầy đủ (.zip) ra USB hoặc Google Drive định kỳ. Dữ liệu chỉ nằm trên máy này; ổ cứng hỏng hoặc mất máy là mất dữ liệu nếu không có bản sao lưu riêng.' },
  ] });

/* ======================== DỰNG FILE ======================== */
const wb = new ExcelJS.Workbook();
wb.creator = 'Kế Toán Công Trình';
wb.title = 'Hướng dẫn sử dụng Kế Toán Công Trình';
wb.created = new Date();

const FONT = 'Calibri';
const vien = { top: { style: 'thin', color: { argb: 'FFD9D6CD' } }, left: { style: 'thin', color: { argb: 'FFD9D6CD' } }, bottom: { style: 'thin', color: { argb: 'FFD9D6CD' } }, right: { style: 'thin', color: { argb: 'FFD9D6CD' } } };

// Liên kết sang sheet khác bằng công thức HYPERLINK (hyperlink của exceljs ghi thêm một liên kết ngoài, Excel có thể báo lỗi khi bấm)
function lienKet(sheet, nhan) {
  const q = (t) => String(t).replace(/"/g, '""');
  const dich = "#'" + sheet.replace(/'/g, "''") + "'!A1";
  return { formula: 'HYPERLINK("' + q(dich) + '","' + q(nhan) + '")', result: nhan };
}

function soDong(text, rong) {
  const cpl = Math.max(8, Math.floor(rong * 1.02));
  return String(text || '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / cpl)), 0);
}
const cao = (dong) => Math.max(20, dong * 15.5 + 6);

function khungSheet(ws, tieuDe, mota) {
  ws.views = [{ showGridLines: false }];
  ws.columns = [{ width: COT.A }, { width: COT.B }, { width: COT.C }, { width: COT.D }];
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 } };
  ws.getRow(1).height = 8;
  ws.mergeCells('B2:D2');
  const t = ws.getCell('B2');
  t.value = tieuDe;
  t.font = { name: FONT, size: 18, bold: true, color: { argb: 'FFFFFFFF' } };
  t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MAU.cover } };
  t.alignment = { vertical: 'middle', wrapText: true, indent: 1 };
  ws.getRow(2).height = Math.max(34, soDong(tieuDe, 100 * 0.62) * 24);
  ws.mergeCells('B3:D3');
  const m = ws.getCell('B3');
  m.value = mota;
  m.font = { name: FONT, size: 11, italic: true, color: { argb: MAU.chu2 } };
  m.alignment = { vertical: 'middle', wrapText: true, indent: 1 };
  m.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MAU.dau } };
  ws.getRow(3).height = cao(soDong(mota, COT.B + COT.C + COT.D - 4));
  const lk = ws.getCell('B4');
  lk.value = lienKet('Mục lục', '← Về Mục lục');
  lk.font = { name: FONT, size: 10, underline: true, color: { argb: 'FF7A5F22' } };
  return 5;
}

function veSheet(sh) {
  const ws = wb.addWorksheet(sh.ten, { properties: { tabColor: { argb: MAU.vang } } });
  let r = khungSheet(ws, sh.tieuDe, sh.mota);
  let nAnh = 0;
  for (const k of sh.khoi) {
    r += 1; // dòng trống ngăn cách
    if (k.h) {
      ws.mergeCells(r, 2, r, 4);
      const c = ws.getCell(r, 2);
      c.value = k.h;
      c.font = { name: FONT, size: 13, bold: true, color: { argb: MAU.chu } };
      c.border = { bottom: { style: 'medium', color: { argb: MAU.vang } } };
      c.alignment = { vertical: 'middle' };
      ws.getRow(r).height = 24;
      r += 1;
    } else if (k.p) {
      ws.mergeCells(r, 2, r, 4);
      const c = ws.getCell(r, 2);
      c.value = k.p;
      c.font = { name: FONT, size: 11, color: { argb: MAU.chu } };
      c.alignment = { vertical: 'top', wrapText: true };
      ws.getRow(r).height = cao(soDong(k.p, COT.B + COT.C + COT.D - 2));
      r += 1;
    } else if (k.luuY) {
      ws.mergeCells(r, 2, r, 4);
      const c = ws.getCell(r, 2);
      c.value = '⚠ Lưu ý: ' + k.luuY;
      c.font = { name: FONT, size: 11, bold: true, color: { argb: 'FF5F4A19' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MAU.luu } };
      c.alignment = { vertical: 'middle', wrapText: true, indent: 1 };
      c.border = { left: { style: 'thick', color: { argb: MAU.vang } } };
      ws.getRow(r).height = cao(soDong(k.luuY, COT.B + COT.C + COT.D - 8) + 0.3);
      r += 1;
    } else if (k.buoc || k.bang) {
      const dau = k.bang ? k.bang.dau : ['Thao tác', 'Cách làm', 'Lưu ý'];
      const dong = k.bang ? k.bang.dong : k.buoc;
      dau.forEach((t, i) => {
        const c = ws.getCell(r, 2 + i);
        c.value = t;
        c.font = { name: FONT, size: 11, bold: true, color: { argb: MAU.chu } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MAU.dau } };
        c.border = vien;
        c.alignment = { vertical: 'middle', wrapText: true, indent: 1 };
      });
      ws.getRow(r).height = 22;
      r += 1;
      dong.forEach((d, idx) => {
        let max = 1;
        [0, 1, 2].forEach((i) => {
          const c = ws.getCell(r, 2 + i);
          c.value = d[i] || '';
          c.font = { name: FONT, size: 11, bold: i === 0, color: { argb: MAU.chu } };
          c.alignment = { vertical: 'top', wrapText: true, indent: 1 };
          c.border = vien;
          if (idx % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8F6F0' } };
          max = Math.max(max, soDong(d[i], [COT.B, COT.C, COT.D][i] - 3));
        });
        ws.getRow(r).height = cao(max);
        r += 1;
      });
    } else if (k.anh) {
      const f = path.join(ANH, k.anh + '.png');
      if (!fs.existsSync(f)) throw new Error('Thiếu ảnh ' + f);
      const id = wb.addImage({ buffer: fs.readFileSync(f), extension: 'png' });
      const soDongAnh = Math.ceil(ANH_CAO / 20) + 1;
      for (let i = 0; i < soDongAnh; i++) ws.getRow(r + i).height = 15;
      ws.addImage(id, { tl: { col: 1, row: r - 1 + 0.15 }, ext: { width: ANH_RONG, height: ANH_CAO }, editAs: 'oneCell' });
      r += soDongAnh;
      ws.mergeCells(r, 2, r, 4);
      const c = ws.getCell(r, 2);
      c.value = k.chuThich;
      c.font = { name: FONT, size: 10, italic: true, color: { argb: MAU.chu2 } };
      c.alignment = { horizontal: 'center' };
      ws.getRow(r).height = 20;
      r += 1;
      nAnh += 1;
    }
  }
  return nAnh;
}

// Mục lục (sheet đầu)
const ml = wb.addWorksheet('Mục lục', { properties: { tabColor: { argb: MAU.cover } } });
ml.views = [{ showGridLines: false }];
ml.columns = [{ width: COT.A }, { width: 30 }, { width: 84 }, { width: 26 }];
ml.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
ml.getRow(1).height = 8;
ml.mergeCells('B2:D2');
ml.getCell('B2').value = 'KẾ TOÁN CÔNG TRÌNH — HƯỚNG DẪN SỬ DỤNG';
ml.getCell('B2').font = { name: FONT, size: 22, bold: true, color: { argb: 'FFFFFFFF' } };
ml.getCell('B2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MAU.cover } };
ml.getCell('B2').alignment = { vertical: 'middle', indent: 1 };
ml.getRow(2).height = 46;
ml.mergeCells('B3:D3');
ml.getCell('B3').value = 'Phần mềm kế toán chạy trên máy tính của bạn, không cần Internet. Hai phần làm việc chung một chỗ: Sổ quỹ thu chi và Chi phí công trình (kèm công nợ nhà cung cấp, báo cáo). Tài liệu này có ảnh chụp màn hình và hướng dẫn từng bước cho mọi chức năng. Ảnh dùng dữ liệu mẫu (bịa).';
ml.getCell('B3').font = { name: FONT, size: 11, italic: true, color: { argb: MAU.chu2 } };
ml.getCell('B3').alignment = { wrapText: true, vertical: 'middle', indent: 1 };
ml.getCell('B3').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MAU.dau } };
ml.getRow(3).height = 52;
let rr = 5;
['Sheet (bấm để mở)', 'Nội dung', 'Dùng khi'].forEach((t, i) => {
  const c = ml.getCell(rr, 2 + i);
  c.value = t;
  c.font = { name: FONT, size: 11, bold: true };
  c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MAU.dau } };
  c.border = vien;
  c.alignment = { indent: 1, vertical: 'middle' };
});
ml.getRow(rr).height = 22;
const DUNG_KHI = {
  '1. Bắt đầu': 'Lần đầu cài đặt, kích hoạt; cần nắm quy trình làm việc',
  '2. Tổng quan': 'Muốn hiểu màn hình chính và khung chung',
  '3. Ghi thu chi': 'Ghi tiền thu chi, in phiếu, đánh số chứng từ',
  '4. Chi phí công trình': 'Nhập hóa đơn mua hàng, xem sổ chi phí, nhập Excel',
  '5. Công nợ NCC': 'Theo dõi nợ nhà cung cấp, in biên bản đối chiếu',
  '6. Báo cáo': 'Xem phân tích, tổng hợp, giá vật tư',
  '7. Danh mục': 'Thêm công trình, NCC, vật tư; gộp mã trùng',
  '8. Kiểm soát sổ sách': 'Kiểm quỹ, khóa sổ, xem nhật ký, khôi phục thùng rác',
  '9. Cài đặt, sao lưu': 'Đổi thông tin, logo; sao lưu, khôi phục; đăng nhập',
  '10. Phím tắt': 'Muốn nhập liệu nhanh bằng bàn phím',
  '11. Xử lý sự cố': 'Gặp thông báo lỗi hoặc cần quay lại dữ liệu cũ',
};
let tongAnh = 0;
SHEETS.forEach((sh) => {
  rr += 1;
  const l = ml.getCell(rr, 2);
  l.value = lienKet(sh.ten, sh.ten);
  l.font = { name: FONT, size: 11, bold: true, underline: true, color: { argb: 'FF7A5F22' } };
  const t = ml.getCell(rr, 3);
  t.value = sh.tieuDe;
  const u = ml.getCell(rr, 4);
  u.value = DUNG_KHI[sh.ten] || '';
  [l, t, u].forEach((c) => { c.border = vien; c.alignment = { vertical: 'top', wrapText: true, indent: 1 }; if (c !== l) c.font = { name: FONT, size: 11 }; });
  ml.getRow(rr).height = cao(Math.max(soDong(sh.tieuDe, 80), soDong(u.value, 24)));
});
rr += 2;
ml.mergeCells(rr, 2, rr, 4);
ml.getCell(rr, 2).value = '⚠ Quy ước công nợ: DƯ CÓ = mình còn phải trả nhà cung cấp. DƯ NỢ = mình đã ứng trước / trả dư. Công nợ không bao giờ hiện số âm.';
ml.getCell(rr, 2).font = { name: FONT, size: 11, bold: true, color: { argb: 'FF5F4A19' } };
ml.getCell(rr, 2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MAU.luu } };
ml.getCell(rr, 2).alignment = { wrapText: true, vertical: 'middle', indent: 1 };
ml.getCell(rr, 2).border = { left: { style: 'thick', color: { argb: MAU.vang } } };
ml.getRow(rr).height = 36;
rr += 2;
ml.mergeCells(rr, 2, rr, 4);
ml.getCell(rr, 2).value = 'Cần hỗ trợ: liên hệ nhà cung cấp phần mềm. Khi báo lỗi hãy gửi kèm ảnh chụp màn hình và mô tả thao tác vừa làm.';
ml.getCell(rr, 2).font = { name: FONT, size: 10, italic: true, color: { argb: MAU.chu2 } };

SHEETS.forEach((sh) => { tongAnh += veSheet(sh); });
wb.xlsx.writeFile(RA).then(() => {
  console.log('Đã tạo ' + RA + ' — ' + (SHEETS.length + 1) + ' sheet, ' + tongAnh + ' ảnh, ' + (fs.statSync(RA).size / 1048576).toFixed(1) + ' MB');
}).catch((e) => { console.error('Lỗi: ' + e.message); process.exit(1); });
