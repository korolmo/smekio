import { test, expect } from './browser';

for (const outcome of ['requested','cancelled','failed','unavailable']) {
  test(`системная отправка: ${outcome}`, async ({page}) => {
    await page.addInitScript(outcome => {
      let calls = 0;
      Object.defineProperty(navigator,'canShare',{value: () => outcome !== 'unavailable'});
      Object.defineProperty(navigator,'share',{value: async (data: ShareData) => {
        calls++;
        document.body.dataset.calls = String(calls);
        document.body.dataset.shared = JSON.stringify([...new Uint8Array(await data.files![0].arrayBuffer())]);
        if(outcome==='cancelled') throw new DOMException('cancel','AbortError');
        if(outcome==='failed') throw new DOMException('denied','NotAllowedError');
      }});
    },outcome);
    await page.goto("/#/measure");
    const bytes = await page.evaluate(() => Array.from(atob(document.createElement('canvas').toDataURL().split(',')[1]), c=>c.charCodeAt(0)));
    await page.locator('#file').setInputFiles({name:'test.png', mimeType:'image/png', buffer:Buffer.from(bytes)});
    await expect(page.locator('#photo')).toBeVisible();
    await page.locator('#save').click();
    // Кодирование в занятой вкладке Chrome иногда длится больше пяти секунд.
    await expect(page.locator('#export-status')).not.toHaveText('Готовим файл…', {timeout: 15000});
    await expect(page.locator('#share')).toBeEnabled();
    await expect(page.locator('body')).not.toHaveAttribute('data-calls', '1');
    const preview = await page.locator('#export-image').evaluate(async img=>JSON.stringify([...new Uint8Array(await (await fetch((img as HTMLImageElement).src)).arrayBuffer())]));
    await page.locator('#share').click();
    await expect(page.locator('#export-status')).toContainText({requested:'Доставка файла не подтверждена',cancelled:'отменена',failed:'Не удалось',unavailable:'недоступна'}[outcome]!);
    if(outcome!=='unavailable') {
      await expect(page.locator('body')).toHaveAttribute('data-calls','1');
      await expect(page.locator('body')).toHaveAttribute('data-shared',preview);
    }
    await expect(page.locator('#download')).toBeEnabled();
  });
}
