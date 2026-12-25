import { test, expect, type Page } from "./browser";
import { picture, download } from "./files";

test("вход из документов, проверка углов и две страницы в скачанном PDF", async ({page}) => {
  await page.goto("/#/tools");
  await page.getByRole("button", { name: "Все 13 инструментов" }).click();
  await page.getByRole("button", {name:"Документы", exact:true}).click();
  await page.getByRole("link",{name:"Сканер", exact:true}).click({timeout:4000});
  await expect(page.getByRole("heading",{name:"Сканер",exact:true})).toBeVisible();

  await page.locator("#file").setInputFiles(await documentPhoto(page));
  await expect(page.locator("#hint")).toContainText("нашли", {ignoreCase:true});
  const handle = page.getByRole("button",{name:/Верхний левый/});
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await expect(handle).toHaveAccessibleName(/51.*20/);
  await page.locator("#rectify").click();
  const result = page.locator("#result");
  const pixel = () => result.evaluate((c:HTMLCanvasElement) =>
    [...c.getContext("2d")!.getImageData(20,20,1,1).data]);
  await expect(result).toBeVisible();
  expect((await pixel())[0]).toBe(200);
  await page.locator("#enhance").click();
  expect((await pixel())[0]).toBeGreaterThan(210);
  await page.locator("#edit").click();
  await expect(handle).toHaveAccessibleName(/51.*20/);
  await page.locator("#rectify").click();
  await page.locator("#enhance").click();
  await page.locator("#send-pdf").click();
  await expect(page.locator("#pages li[data-state=ready]")).toHaveCount(1);
  await page.locator("#build").click();
  await expect(page.locator("#save[href]")).toBeVisible();
  const back = page.getByRole("link",{name:"Вернуться к сканеру"});
  await back.click();
  await expect(page.locator("#result")).toBeVisible();
  await expect(page.locator("#enhance")).toHaveAttribute("aria-pressed","true");
  await page.locator("#file").setInputFiles(await picture(page,160,100,"blue"));
  await expect(page.locator("#hint")).toContainText("весь кадр");
  await page.locator("#rectify").click();
  const send = page.locator("#send-pdf");
  await send.click();
  await page.locator('dialog[open] [value=cancel]').click();
  await expect(send).toBeVisible();
  await page.goForward();
  await expect(page.locator("#save[href]")).toBeVisible();
  await expect(page.locator("#pages li")).toHaveCount(1);
  await back.click();
  await send.click();
  await page.getByRole("button",{name:"Добавить в конец"}).click();
  await expect(page.locator("#pages li[data-state=ready]")).toHaveCount(2);
  await expect(page.locator("#save[href]")).toHaveCount(0);
  await page.locator("#build").click();
  const pdf = await download(page,page.locator("#save"));
  expect(pdf.toString("latin1")).toContain("/Count 2");
  expect(pdf.toString("latin1")).toContain("/Width 160 /Height 100");
  expect(pdf.includes(Buffer.from("PRIVATE"))).toBe(false);
  const start = pdf.indexOf(Buffer.from([255,216]));
  const jpeg = pdf.subarray(start,pdf.indexOf(Buffer.from([255,217]),start)+2);
  const [paper, ink] = await page.evaluate(async data => {
    const img = new Image();
    img.src = "data:image/jpeg;base64,"+data;
    await img.decode();
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.drawImage(img,0,0);
    return [20,80].map(x => [...ctx.getImageData(x,x===20?20:61,1,1).data]);
  },jpeg.toString("base64"));
  expect(paper[0]).toBeGreaterThan(210);
  expect(ink[2]-ink[0]).toBeGreaterThan(80);
});

async function documentPhoto(page:Page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width=200; c.height=160;
    const g=c.getContext("2d")!;
    g.fillStyle="#333";
    g.fillRect(0,0,200,160);
    g.fillStyle="#c8c8c8";
    for(let y=20;y<=140;y++){
      const left = Math.ceil(50-(y-20)/4);
      g.fillRect(left,y,201-2*left,1);
    }
    g.fillStyle="#2031ba";
    g.fillRect(83,48,34,25);
    return c.toDataURL().split(",")[1];
  });
  return {name:"PRIVATE.png",mimeType:"image/png",buffer:Buffer.from(b64,"base64")};
}

for (const width of [320,768,1440]) {
  test("правка мышью, отказ камеры, ошибка файла и очистка на "+width, async ({page},info) => {
    await page.setViewportSize({width,height:width===320?568:900});
    await page.emulateMedia({colorScheme:"dark"});
    await page.addInitScript(() => {
      Object.defineProperty(navigator,"mediaDevices",{value:{
        getUserMedia:async()=>{throw new DOMException("denied","NotAllowedError")}
      }});
    });
    await page.goto("/#/scanner");
    const fits = async () => expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await fits();
    await page.locator("#camera").click();
    await expect(page.locator("#error")).toContainText("доступа");
    const file = page.locator("#file");
    await file.setInputFiles(await documentPhoto(page));
    const corner=page.locator(".corner").first();
    await expect(corner).toBeVisible();
    await corner.scrollIntoViewIfNeeded();
    const box=(await corner.boundingBox())!;
    await page.mouse.move(box.x+22,box.y+22);
    await page.mouse.down();
    await page.mouse.move(box.x+39,box.y+38);
    await page.mouse.up();
    await expect(corner).not.toHaveAccessibleName(/50.*20/);
    await page.locator("#full").click();
    await expect(corner).toHaveAccessibleName(/0.*0/);
    await fits();
    if(info.project.name==="chromium") await page.screenshot({path:info.outputPath("corners.png"),fullPage:true});
    await file.setInputFiles({name:"bad.jpg",mimeType:"image/jpeg",buffer:Buffer.from("bad")});
    await expect(page.locator("#error")).toBeVisible();
    await expect(corner).toBeVisible();
    await page.locator("#rectify").click();
    await expect(page.locator("#result")).toBeVisible();
    await fits();
    page.once("dialog", d=>d.accept());
    await page.locator("#clear-session").click();
    await expect(page.locator("#drop")).toBeVisible();
    await expect(page.locator("#result")).toBeHidden();
  });
}

test("отмена и снимок с имитируемой камеры освобождают видеодорожки",async ({page,browserName})=>{
  test.skip(browserName!=="chromium","Видеопоток из canvas проверяется в Chromium");
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,"mediaDevices",{value:{getUserMedia:async()=>{
      const c=document.createElement("canvas"), ctx=c.getContext("2d")!;
      const stream=c.captureStream(10);
      Reflect.set(window,"track",stream.getVideoTracks()[0]);
      setTimeout(()=>ctx.fillRect(0,0,300,150),100);
      return stream;
    }}});
  });
  await page.goto("/#/scanner");
  const stopped=async()=>expect.poll(()=>page.evaluate(()=>Reflect.get(window,"track").readyState)).toBe("ended");
  await page.locator("#camera").click();
  await page.locator("#cancel-camera").click();
  await expect(page.locator("#camera")).toBeFocused();
  await stopped();
  await expect(page.locator("#drop")).toBeVisible();
  await page.locator("#camera").click();
  await page.locator("#take-photo").click();
  await expect(page.locator("#rectify")).toBeVisible();
  await stopped();
  await page.locator("#rectify").click();
  await page.locator("#send-pdf").click();
  await expect(page.locator("#pages li[data-state=ready]")).toHaveCount(1);
});
