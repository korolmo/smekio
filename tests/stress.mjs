// Windows: npm run build && node tests/stress.mjs. Отдельно от функционального прогона.
import {chromium, expect} from "@playwright/test";
import {preview} from "vite";
import {execFileSync} from "node:child_process";
import {strict as assert} from "node:assert";
import {stat, writeFile, mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import os from "node:os";

const server = await preview({preview:{host:"127.0.0.1",port:4368,strictPort:true}});
try {
  for (const size of [512,4000]) await run(size);
} finally {
  await server.close();
}

async function run(size) {
  const browser = await chromium.launch({channel:"chrome"});
  try {
    console.log(os.release(),os.cpus()[0].model,Math.round(os.totalmem()/2**30),"GiB",browser.version());
    const session = await browser.newBrowserCDPSession();
    async function rendererMemory() {
      const {processInfo} = await session.send("SystemInfo.getProcessInfo");
      const ids = processInfo.filter(p=>p.type==="renderer").map(p=>p.id);
      assert.ok(ids.length);
      const rss = execFileSync("powershell.exe",["-NoProfile","-Command",
        "(Get-Process -Id "+ids.join(",")+" -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum).Sum"],
        {windowsHide:true,encoding:"utf8"});
      return {rendererCount:ids.length,rendererMiB:Math.round(Number(rss)/2**20)};
    }
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const cdp = await page.context().newCDPSession(page);
    page.on("dialog", dialog => dialog.accept());
    await page.addInitScript(() => {
      const decode = window.createImageBitmap.bind(window);
      const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
      const urls = new Set();
      let active = 0;
      window.resources = () => [active,urls.size];
      window.createImageBitmap = async (...args) => {
        const bitmap = await decode(...args);
        active++;
        const close = bitmap.close.bind(bitmap);
        bitmap.close = () => { if (bitmap.width) active--; close(); };
        return bitmap;
      };
      URL.createObjectURL = blob => {const url=create(blob); urls.add(url); return url;};
      URL.revokeObjectURL = url => {urls.delete(url); revoke(url);};
    });
    await page.goto(server.resolvedUrls.local[0]+"#/measure");
    const file = await page.evaluate(size => {
      const c = document.createElement("canvas");
      c.width = c.height = size;
      const ctx = c.getContext("2d");
      const gradient = ctx.createLinearGradient(0,0,size,size);
      gradient.addColorStop(0,"#795637");gradient.addColorStop(1,"#e1f4fa");
      ctx.fillStyle = gradient; ctx.fillRect(0,0,size,size);
      for(let y=0;y<size;y+=32) ctx.strokeRect(0,y,size,16);
      const data = c.toDataURL("image/jpeg",.92);
      c.width = c.height = 0;
      return data.split(",")[1];
    },size);
    const buffer = Buffer.from(file,"base64");
    await mkdir("test-results",{recursive:true});
    const path = resolve("test-results", "stress-"+size+".jpg");
    await writeFile(path,buffer);
    console.log("side",size,"bytes",buffer.length);
    for(let i=1;i<=10;i++) {
      const start = performance.now();
      await page.locator("#file").setInputFiles(path);
      await expect(page.locator("#resolution")).toHaveText(size===512?"512 × 512 px":"2000 × 2000 px");
      await expect(page.locator("#count")).toHaveText("0 объектов");
      const opened = performance.now();
      await page.locator("#keyboard-add").click();
      await page.locator("#value").fill("94");
      await page.keyboard.press("Enter");
      await page.locator("#end-a").focus();
      for(let j=0;j<50;j++) await page.keyboard.press("ArrowRight");
      await expect(page.locator("#undo")).toBeEnabled();
      const edited = performance.now();
      await page.locator("#save").click();
      for (const mime of ["image/jpeg","image/png"]) {
        if (await page.locator("#format").inputValue() !== mime)
          await page.locator("#format").selectOption(mime);
        const encoding = performance.now();
        await expect(page.locator("#export-status")).not.toHaveText("Готовим файл…",{timeout:30000});
        await expect(page.locator("#export-status")).toContainText("Можно скачать");
        if (performance.now()-encoding>2000) console.log("slow", i, mime, Math.round(performance.now()-encoding));
        const [download] = await Promise.all([page.waitForEvent("download"),page.locator("#download").click()]);
        assert.equal(download.suggestedFilename(),mime==="image/jpeg"?"smekio.jpg":"smekio.png");
        assert.ok((await stat(await download.path())).size>0);
        await download.delete();
      }
      await page.locator("#back").click();
      await expect(page.getByRole("listitem")).toHaveText(["94 см"]);
      const end = performance.now();
      const resources = await page.evaluate(()=>window.resources());
      assert.deepEqual(resources,[1,0]);
      if (i===10) {
        for(let j=0;j<50;j++) await page.locator("#undo").press("Enter");
        await expect(page.locator("#undo")).toBeDisabled();
        await expect(page.getByRole("listitem")).toHaveText(["94 см"]);
      }
      if (process.env.SMEKIO_GC) await cdp.send("HeapProfiler.collectGarbage");
      const {usedSize} = await cdp.send("Runtime.getHeapUsage");
      console.log(JSON.stringify({i,ms:[opened-start,edited-opened,end-edited,end-start].map(Math.round),
        resources,...await rendererMemory(),heapMiB:+(usedSize/2**20).toFixed(1)}));
    }
    await cdp.send("HeapProfiler.collectGarbage");
    console.log("after GC", await rendererMemory(), await cdp.send("Memory.getDOMCounters"));
    assert.deepEqual(await page.pageErrors(),[]);
  } finally { await browser.close(); }
}
