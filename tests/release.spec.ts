import {test, expect, type Page} from "./browser";
import {readFile, writeFile} from "node:fs/promises";

test.use({ hasTouch: true, viewport: {width: 390, height: 844} });

async function checkLayout(page: Page) {
  const issues = await page.evaluate(() => {
    const root = document.querySelector("dialog[open]") ?? document.documentElement;
    const issues = root.scrollWidth > root.clientWidth + 1 ? ["прокрутка по горизонтали"] : [];
    for (const el of root.querySelectorAll("button,input,select")) {
      const {width, height} = el.getBoundingClientRect();
      if (width && height && Math.min(width, height) < 44)
        issues.push(el.id + " " + width + "×" + height);
    }
    return issues;
  });
  expect(issues).toEqual([]);
}

test("локальный файл → касания → обе копии → расчёт → возврат без сети и сохранения сеанса", async ({page,context}, info) => {
  const requests: string[] = [];
  const local = new URL(info.project.use.baseURL!).origin;
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.protocol === "blob:" || url.protocol === "data:") return route.continue();
    if (url.origin !== local || route.request().method() !== "GET") return route.abort();
    return route.continue();
  });
  let loaded = false;
  context.on("request", r => {
    const url = new URL(r.url());
    if (/^https?:$/.test(url.protocol) && (loaded || url.origin !== local || r.method() !== "GET"))
      requests.push(r.method()+" "+url.href);
  });
  page.on("websocket", ws => requests.push(ws.url()));
  await page.goto("/#/measure");
  await expect(page.locator("#start")).toBeVisible();
  const jpeg = await page.evaluate(async () => {
    await document.fonts.ready;
    const c = document.createElement("canvas");
    c.width = 512; c.height = 382;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#bbcbd8"; ctx.fillRect(0,0,512,382);
    ctx.fillStyle = "#f4ead6"; ctx.fillRect(65,35,380,300);
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  loaded = true;
  const bytes = Buffer.from(jpeg,"base64");
  const marker = Buffer.from("GPS-SMEKIO-TEST");
  const comment = Buffer.from([255,254,0,marker.length+2]);
  const original = Buffer.concat([bytes.subarray(0,2),comment,marker,bytes.subarray(2)]);
  const path = info.outputPath("local.jpg");
  await writeFile(path,original);
  const [picker] = await Promise.all([page.waitForEvent("filechooser"),page.locator("#start").tap()]);
  await picker.setFiles(path);
  await expect(page.locator("#resolution")).toHaveText("512 × 382 px");
  await checkLayout(page);
  const photo = page.locator("#photo");
  async function mark(points: number[][], text: string) {
    await photo.scrollIntoViewIfNeeded();
    const box = (await photo.boundingBox())!;
    const scale = Math.min(box.width/512,box.height/382);
    for(const [u,v] of points) {
      await photo.tap({position:{x:box.width/2+(u-.5)*512*scale,y:box.height/2+(v-.5)*382*scale}});
    }
    if (text !== "Здесь плинтус")
      await expect(page.locator("#units [aria-pressed=true]")).toHaveText("см");
    await page.locator("#value").fill(text);
    await checkLayout(page);
    await page.getByRole("button",{name:"Готово",exact:true}).tap();
  }
  await mark([[.16,.35],[.7,.35]],"94");
  await mark([[.87,.2],[.87,.81]],"150");
  await page.locator("#callout").tap();
  await mark([[.64,.86],[.32,.68]],"Здесь плинтус");
  await page.setViewportSize({width:844,height:390});
  await checkLayout(page);
  await page.setViewportSize({width:390,height:844});
  await page.locator("#save").tap();
  for(const mime of ["image/jpeg","image/png"]) {
    if(mime==="image/png") await page.locator("#format").selectOption(mime);
    await expect(page.locator("#download")).toBeEnabled();
    await checkLayout(page);
    const [download] = await Promise.all([page.waitForEvent("download"),page.locator("#download").tap()]);
    const result = await readFile((await download.path())!);
    expect(result.includes(marker)).toBe(false);
    expect(result.includes(Buffer.from("Exif\0\0"))).toBe(false);
    expect(result[0]).toBe(mime==="image/png" ? 137 : 255);
    if(mime==="image/png") await page.screenshot({path:info.outputPath("preview.png")});
  }
  await page.locator("#check-furniture").tap();
  await checkLayout(page);
  await page.locator("#axis-0").selectOption({index:1});
  await page.locator("#axis-2").selectOption({index:2});
  for (const bad of ["-1","0","абв",""]) {
    await page.locator("#room-1").fill(bad);
    await expect(page.locator("#confirm-continue")).toBeDisabled();
  }
  await page.locator("#room-1").fill("45,5");
  await page.locator("#confirm-continue").tap();
  for (const [i,n] of ["90","44","80"].entries()) await page.locator("#furniture-"+i).fill(n);
  await expect(page.locator("#limits")).toHaveText("92 × 43,5 × 149 см");
  await expect(page.locator("#remaining")).toContainText("Глубина: не хватает 0,5 см");
  await checkLayout(page);
  const [scheme] = await Promise.all([page.waitForEvent("download"),page.locator("#diagram-save").tap()]);
  await scheme.saveAs(info.outputPath("scheme.png"));
  await page.locator("#fit-back").tap();
  await expect(page.getByRole("listitem")).toHaveText(["94 см","150 см","Здесь плинтус"]);
  await page.locator("#save").tap();
  await page.locator("#check-furniture").tap();
  await expect(page.locator("#room-1")).toHaveValue("");
  await page.keyboard.press("Escape");
  expect((await readFile(path)).equals(original)).toBe(true);
  expect(await context.storageState({indexedDB:true})).toEqual({cookies:[],origins:[{origin:local,localStorage:[{name:"smekio.preferences.v1",value:JSON.stringify({theme:"light dark",fox:true,favorites:[],recent:["measure"]})}],indexedDB:[]}]});
  expect(await page.evaluate(async () => [sessionStorage.length, (await caches.keys()).length,
    (await navigator.serviceWorker.getRegistrations()).length])).toEqual([0,0,0]);
  expect(requests).toEqual([]);
  loaded = false;
  await page.reload();
  await expect(page.locator("#photo")).toBeHidden();
  await expect(page.getByRole("listitem")).toHaveCount(0);
});
