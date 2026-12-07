'use strict';
/* Các form nhập KHÔNG tự nhớ / tự điền nhà cung cấp và công trình (để không ghi nhầm khi quên chọn lại):
 *  - Phiếu nhập chi phí: phiếu mới trống NCC + công trình dù đã chọn công trình ở thanh trên và vừa ghi phiếu trước;
 *    dòng mới không chép công trình từ dòng trên; ghi xong phiếu thì phiếu kế tiếp trống.
 *  - Ghi thu / chi: phiếu mới trống NCC + công trình sau khi vừa ghi phiếu trước; "Ghi sổ và ghi tiếp" mở phiếu mới tinh (KN4).
 *  - Số dư đầu kỳ NCC từ màn Công nợ: không điền sẵn NCC / công trình đang lọc. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, KT } = require('./helpers');
const { SKIP, openPage, settle, chonCongTrinh, dienBatBuoc } = require('./ui-helpers');

async function seed(srv) {
  await srv.ok('POST', '/api/projects', { ma: 'CT1', ten: 'Công trình 1' });
  await srv.ok('POST', '/api/projects', { ma: 'CT2', ten: 'Công trình 2' });
  await srv.ok('POST', '/api/suppliers', { ma: 'NCC1', ten: 'NCC 1' });
  await srv.ok('POST', '/api/cost-groups', { ma: 'G1', ten: 'Vật liệu' }).catch(() => {});
}

test('KN1 phiếu nhập chi phí: không nhớ NCC / công trình (thanh trên, phiếu trước, dòng trên)', { skip: SKIP, timeout: 120000 }, async () => {
  const srv = await startServer({});
  await seed(srv);
  const { browser, page, errors } = await openPage(srv, '#/cp-so');
  try {
    await chonCongTrinh(page, 'CT1'); // công trình đang chọn ở thanh trên
    await page.evaluate(() => { location.hash = '#/cp-nhap'; });
    await page.waitForSelector('#cp-head'); await settle(page);
    assert.equal(await page.inputValue('#cp-head input[name=maNCC]'), '', 'NCC trống');
    assert.equal(await page.inputValue('tr[data-row="0"] [data-col=ct]'), '', 'công trình trống dù thanh trên đã chọn CT1');
    assert.equal(await page.inputValue('tr[data-row="0"] [data-col=nha]'), '');
    // gõ dòng đầu rồi thêm dòng mới: dòng mới không chép công trình
    await page.fill('tr[data-row="0"] [data-col=ct]', 'CT2'); await page.locator('tr[data-row="0"] [data-col=ct]').dispatchEvent('change');
    await page.fill('tr[data-row="0"] [data-col=dienGiai]', 'Tiền xe'); await page.fill('tr[data-row="0"] [data-col=thanhTien]', '100000');
    await page.locator('tr[data-row="0"] [data-col=thanhTien]').dispatchEvent('input');
    await page.waitForSelector('tr[data-row="1"]');
    assert.equal(await page.inputValue('tr[data-row="1"] [data-col=ct]'), '', 'dòng mới không chép công trình của dòng trên');
    assert.equal(await page.inputValue('tr[data-row="1"] [data-col=nha]'), '');
    // nhập dở rồi chuyển sang tab khác và quay lại: phiếu mới tinh, không còn NCC / công trình / dòng hàng đã gõ
    await page.fill('#cp-head input[name=maNCC]', 'NCC1'); await page.locator('#cp-head input[name=maNCC]').dispatchEvent('change');
    await page.evaluate(() => { location.hash = '#/cp-so'; });
    await page.waitForSelector('#cl-body'); await settle(page);
    await page.evaluate(() => { location.hash = '#/cp-nhap'; });
    await page.waitForSelector('#cp-head'); await settle(page);
    assert.equal(await page.inputValue('#cp-head input[name=maNCC]'), '', 'quay lại: NCC đã reset');
    assert.equal(await page.inputValue('tr[data-row="0"] [data-col=ct]'), '', 'quay lại: công trình đã reset');
    assert.equal(await page.inputValue('tr[data-row="0"] [data-col=dienGiai]'), '', 'quay lại: dòng hàng đã reset');
    assert.equal(await page.locator('#cp-body tr[data-row]').count(), 1);
    // tải lại cả phần mềm giữa lúc đang nhập: cũng về trống
    await page.fill('#cp-head input[name=maNCC]', 'NCC1'); await page.locator('#cp-head input[name=maNCC]').dispatchEvent('change');
    await page.fill('tr[data-row="0"] [data-col=dienGiai]', 'Tiền xe');
    await page.reload(); await page.waitForSelector('#cp-head'); await settle(page);
    assert.equal(await page.inputValue('#cp-head input[name=maNCC]'), '', 'mở lại phần mềm: NCC trống');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await srv.stop(); }
});

test('KN2 Ghi thu / chi: ghi một phiếu rồi mở phiếu mới → NCC và công trình đều trống', { skip: SKIP, timeout: 120000 }, async () => {
  const srv = await startServer({});
  await seed(srv);
  const { browser, page, errors } = await openPage(srv, '#/so-thu-chi');
  try {
    await chonCongTrinh(page, 'CT1');
    await page.keyboard.press('F3');
    await page.waitForSelector('#entry-form'); await page.waitForTimeout(150);
    assert.equal(await page.inputValue('#entry-page input[name=maNCC]'), '', 'NCC trống');
    assert.equal(await page.inputValue('#entry-page [data-c=maDuAn]'), '', 'công trình trống dù thanh trên đã chọn CT1');
    await page.fill('#entry-page [name=noiDung]', 'Chi thử'); await page.fill('#entry-page [name=chi]', '100000');
    await dienBatBuoc(page, 'NCC1', 'CT1');
    await page.keyboard.press('Control+Enter');
    await page.waitForFunction(() => !document.querySelector('#entry-page'), null, { timeout: 8000 });
    await page.keyboard.press('F3');
    await page.waitForSelector('#entry-form'); await page.waitForTimeout(150);
    assert.equal(await page.inputValue('#entry-page input[name=maNCC]'), '', 'phiếu mới sau khi vừa ghi: NCC trống');
    assert.equal(await page.inputValue('#entry-page [data-c=maDuAn]'), '', 'phiếu mới sau khi vừa ghi: công trình trống');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await srv.stop(); }
});

test('KN4 Ghi thu / chi: "Ghi sổ và ghi tiếp" mở phiếu thứ 2 trống hoàn toàn (không nhớ loại, ngày, số phiếu, NCC, công trình, dòng của phiếu trước)', { skip: SKIP, timeout: 120000 }, async () => {
  const srv = await startServer({});
  await seed(srv);
  const { browser, page, errors } = await openPage(srv, '#/so-thu-chi');
  try {
    await page.keyboard.press('F3');
    await page.waitForSelector('#entry-form'); await page.waitForTimeout(150);
    // phiếu 1: Ủy nhiệm chi, 2 dòng, số gõ tay
    await page.selectOption('#entry-page [name=loaiSo]', 'unc');
    await page.fill('#entry-page [name=soPhieu]', 'TAY-01');
    await page.fill('#entry-page [name=noiDung]', 'Phiếu 1'); await page.fill('#entry-page [name=chi]', '100000');
    await dienBatBuoc(page, 'NCC1', 'CT1');
    await page.fill('#entry-page [name=nguoiNhan]', 'Anh A');
    await page.click('#entry-page [data-act=them-dong]');
    await page.locator('#phieu-dong tbody tr').nth(1).locator('[data-c=maDuAn]').fill('CT1');
    await page.locator('#phieu-dong tbody tr').nth(1).locator('[data-c=chi]').fill('50000');
    await page.click('#entry-page [data-act=save-next]');
    await page.waitForFunction(() => { const p = document.querySelector('#entry-page'); return p && p.querySelector('[name=maNCC]').value === '' && p.querySelector('[name=soPhieu]').value !== 'TAY-01'; }, null, { timeout: 8000 });
    await page.waitForTimeout(150);
    assert.equal(await page.inputValue('#entry-page input[name=maNCC]'), '', 'NCC trống');
    assert.equal(await page.inputValue('#entry-page [data-c=maDuAn]'), '', 'công trình trống');
    assert.equal(await page.inputValue('#entry-page [name=noiDung]'), '');
    assert.equal(await page.inputValue('#entry-page [name=chi]'), '');
    assert.equal(await page.inputValue('#entry-page [name=nguoiNhan]'), '');
    assert.equal(await page.locator('#phieu-dong tbody tr').count(), 1, 'chỉ còn 1 dòng');
    assert.equal(await page.inputValue('#entry-page [name=loaiSo]'), 'chi', 'về Phiếu chi, không nhớ Ủy nhiệm chi');
    assert.ok(await page.isChecked('#entry-page input[name=loai][value=chi]'), 'về Chi tiền');
    assert.equal(await page.inputValue('#entry-page input[name=ngay]'), KT.todayISO(), 'ngày hôm nay');
    assert.doesNotMatch(await page.textContent('#so-hint'), /vừa nhập/i, 'không gợi ý số phiếu trước');
    const st = await srv.db();
    assert.equal(st.entries.filter((e) => e.soPhieu === 'TAY-01').length, 2, 'phiếu 1 đã ghi đủ 2 dòng');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await srv.stop(); }
});

test('KN3 Công nợ NCC: nút thêm số dư đầu kỳ không điền sẵn NCC / công trình đang lọc', { skip: SKIP, timeout: 120000 }, async () => {
  const srv = await startServer({});
  await seed(srv);
  const { browser, page, errors } = await openPage(srv, '#/cp-cong-no');
  try {
    await chonCongTrinh(page, 'CT1');
    await page.evaluate(() => localStorage.setItem('stc.cp.cn.sel', JSON.stringify('NCC1')));
    await page.click('[data-act=dk-add]');
    await page.waitForSelector('#modal-root form'); await page.waitForTimeout(150);
    assert.equal(await page.inputValue('#modal-root input[name=maNCC]'), '');
    assert.equal(await page.inputValue('#modal-root input[name=maDuAn]'), '');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await srv.stop(); }
});
