import { test, expect } from './browser';
import { readFile } from 'node:fs/promises';

test('скачивание готового файла с прозрачным кадром', async ({page}) => {
  await page.goto("/#/measure");
  const bytes = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 382;
    const ctx = c.getContext('2d')!; ctx.fillStyle = '#ff0000'; ctx.fillRect(0,0,100,100);
    return Array.from(atob(c.toDataURL().split(',')[1]), c => c.charCodeAt(0));
  });
  await page.locator('#file').setInputFiles({name:'test.png', mimeType:'image/png', buffer:Buffer.from(bytes)});
  await expect(page.locator('#photo')).toBeVisible();
  await page.locator('#keyboard-add').click();
  await page.locator('#value').fill('94');
  await page.locator('#value').press('Enter');
  const box = (await page.locator('#photo').boundingBox())!;
  const scale = Math.min(box.width/512, box.height/382);
  for (const [u,v] of [[.85,.22],[.85,.78]]) {
    await page.locator('#photo').click({position:{x:(box.width-512*scale)/2+u*512*scale,y:(box.height-382*scale)/2+v*382*scale}});
  }
  await page.locator('#value').fill('150');
  await page.locator('#value').press('Enter');
  await page.locator('#callout').click();
  await page.locator('#keyboard-add').click();
  await page.locator('#value').fill('Здесь плинтус');
  await page.locator('#value').press('Enter');
  await expect(page.getByRole('listitem')).toHaveText(['94 см','150 см','Здесь плинтус']);
  await page.locator('#plus').click();
  await page.getByRole('button',{name:'Сохранить',exact:true}).click({timeout:3000});
  for (const mime of ['image/png','image/jpeg']) {
    await page.locator('#format').selectOption(mime);
    await expect(page.locator('#download')).toBeEnabled();
    const [download] = await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
    expect(download.suggestedFilename()).toBe(mime === 'image/png' ? 'smekio.png' : 'smekio.jpg');
    const data = await readFile((await download.path())!);
    const previewBytes = await page.locator('#export-image').evaluate(async el => [...new Uint8Array(await (await fetch((el as HTMLImageElement).src)).arrayBuffer())]);
    expect(Buffer.from(previewBytes)).toEqual(data);
    expect(data[0]).toBe(mime === 'image/png' ? 137 : 255);
    const result = await page.evaluate(async ({bytes,mime}) => {
      const image = await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:mime}));
      const c = document.createElement('canvas'); c.width=image.width;c.height=image.height;
      const x = c.getContext('2d')!;x.drawImage(image,0,0);
      return { w:image.width,h:image.height, corner:[...x.getImageData(20,20,1,1).data], blank:[...x.getImageData(500,370,1,1).data], line:[...x.getImageData(256,172,1,1).data], vertical:[...x.getImageData(435,191,1,1).data], arrow:[...x.getImageData(243,277,1,1).data], marks: [...x.getImageData(0,0,512,382).data].filter((v,i,a)=>i%4===0 && v>150 && a[i+1]>210 && a[i+2]<160 && a[i+3]===255).length };
    },{bytes:[...data],mime});
    expect([result.w,result.h]).toEqual([512,382]);
    expect(result.corner[0]).toBeGreaterThan(240);
    expect(result.blank[3]).toBe(mime === 'image/png' ? 0 : 255);
    if(mime==='image/jpeg') expect(result.blank.slice(0,3)).toEqual([255,255,255]);
    expect(result.line[3]).toBe(255);
    expect(result.vertical[3]).toBeGreaterThan(150);
    expect(result.arrow[3]).toBeGreaterThan(150);
    expect(result.marks).toBe(0);
  }
  await page.locator('#back').click();
  await expect(page.getByRole('listitem')).toHaveText(['94 см','150 см','Здесь плинтус']);
  await page.locator('#undo').click();
  await page.locator('#redo').click();
  await expect(page.getByRole('listitem')).toHaveText(['94 см','150 см','Здесь плинтус']);
});

test('ошибки кодирования и запоздалый файл после возврата', async ({page}) => {
  await page.goto("/#/measure");
  const bytes = await page.evaluate(() => Array.from(atob(document.createElement('canvas').toDataURL().split(',')[1]), c=>c.charCodeAt(0)));
  await page.locator('#file').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(bytes)});
  await expect(page.locator('#photo')).toBeVisible();
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    Object.defineProperty(window,'restoreEncoder',{value:()=>{HTMLCanvasElement.prototype.toBlob=original;}});
    HTMLCanvasElement.prototype.toBlob = callback => callback(null);
  });
  await page.locator('#save').click();
  await expect(page.locator('#retry')).toBeVisible();
  await expect(page.locator('#download')).toBeDisabled();
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = callback => callback(new Blob(['not a file'],{type:'image/png'}));
  });
  await page.locator('#retry').click();
  await expect(page.locator('#retry')).toBeVisible();
  await expect(page.locator('#share')).toBeDisabled();
  await page.evaluate(() => {
    (window as unknown as {restoreEncoder:()=>void}).restoreEncoder();
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function(callback,type,quality) {
      HTMLCanvasElement.prototype.toBlob = original;
      original.call(this,blob=>{setTimeout(()=>callback(blob),500);},type,quality);
    };
  });
  await page.locator('#retry').click();
  await page.locator('#back').click();
  await page.locator('#keyboard-add').click();
  await page.locator('#value').fill('150');
  await page.locator('#value').press('Enter');
  await page.locator('#save').click();
  await expect(page.locator('#download')).toBeEnabled();
  const url = await page.locator('#export-image').getAttribute('src');
  await page.waitForTimeout(600);
  await expect(page.locator('#export-image')).toHaveAttribute('src',url!);
  await page.locator('#back').click();
  await expect(page.getByRole('listitem')).toHaveText(['150 см']);
});

test('готовая небольшая копия доступна при задержке кодера Canvas', async ({page}) => {
  await page.goto("/#/measure");
  const bytes=await page.evaluate(()=>Array.from(atob(document.createElement('canvas').toDataURL().split(',')[1]),c=>c.charCodeAt(0)));
  await page.locator('#file').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(bytes)});
  await expect(page.locator('#photo')).toBeVisible();
  await page.evaluate(()=>{HTMLCanvasElement.prototype.toBlob=()=>{};});
  await page.locator('#save').click();
  await expect(page.locator('#download')).toBeEnabled();
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
  const file=await readFile((await download.path())!);
  expect([...file.subarray(0,3)]).toEqual([255,216,255]);
});
for (const [width,height] of [[320,568],[390,844],[768,1024],[1440,900]]) {
  test(`превью ${width}×${height}`, async ({page})=>{
    await page.setViewportSize({width,height});
    await page.goto("/#/measure");
    const bytes=await page.evaluate(()=>Array.from(atob(document.createElement('canvas').toDataURL().split(',')[1]),c=>c.charCodeAt(0)));
    await page.locator('#file').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(bytes)});
    await expect(page.locator('#photo')).toBeVisible();
    await page.locator('#save').click();
    await expect(page.locator('#export-image')).toBeVisible();
    await expect(page.locator('#download')).toBeEnabled();
    const box=(await page.locator('#preview').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x+box.width).toBeLessThanOrEqual(width+1);
    await page.locator('#back').click();
    await expect(page.locator('#photo')).toBeVisible();
  });
}


