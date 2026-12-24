import { chromium, expect } from "@playwright/test";
import { preview } from "vite";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 4370, strictPort: true } });
try {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage(),
      cdp = await page.context().newCDPSession(page),
      system = await browser.newBrowserCDPSession();
    await page.goto(server.resolvedUrls.local[0] + "#/compress");
    await page.locator('[data-mode="manual"]').click();
    const data = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 3000;
      c.height = 2000;
      const g = c.getContext("2d"),
        gradient = g.createLinearGradient(0, 0, 3000, 2000);
      gradient.addColorStop(0, "#96edba");
      gradient.addColorStop(1, "#543870");
      g.fillStyle = gradient;
      g.fillRect(0, 0, 3000, 2000);
      for (let i = 0; i < 2000; i += 12) g.strokeRect(0, i, 3000, 4);
      return c.toDataURL("image/jpeg", 0.98).split(",")[1];
    });
    const buffer = Buffer.from(data, "base64"),
      files = Array.from({ length: 30 }, (_, i) => ({
        buffer,
        name: i + ".jpg",
        mimeType: "image/jpeg",
      }));
    const ids = (await system.send("SystemInfo.getProcessInfo")).processInfo
      .filter((p) => p.type === "renderer")
      .map((p) => p.id);
    async function sample() {
      const { usedSize } = await cdp.send("Runtime.getHeapUsage");
      const rss = execFileSync(
        "powershell.exe",
        [
          "-NoProfile",
          "-Command",
          "(Get-Process -Id " +
            ids.join(",") +
            " -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum).Sum",
        ],
        { windowsHide: true, encoding: "utf8" },
      );
      return [Math.round(Number(rss) / 2 ** 20), +(usedSize / 2 ** 20).toFixed(1)];
    }
    await cdp.send("HeapProfiler.collectGarbage");
    const before = await sample();
    let peak = before;
    await page.locator("#file").setInputFiles(files);
    const start = performance.now();
    await page.locator("#batchApply").click();
    while (!(await page.locator("#batchZip").isVisible())) {
      const point = await sample();
      peak = point.map((n, i) => Math.max(n, peak[i]));
      assert(performance.now() - start < 180000);
    }
    const ms = Math.round(performance.now() - start);
    await expect(page.locator("#batchList [href][download]")).toHaveCount(30);
    await expect(page.locator("#batchList li[data-state=ready]")).toHaveCount(30);
    const [d] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("#batchZip").click(),
    ]);
    const bytes = (await import("node:fs/promises")).readFile;
    const zip = await bytes(await d.path());
    assert(!zip.includes(buffer));
    await page.locator("#batchPdf").click();
    await expect(page.locator("#selection-info")).toContainText("30 из 30");
    await page.locator("#send-pdf").click();
    await expect(page.locator("#build")).toBeEnabled({ timeout: 60000 });
    page.once("dialog", (d) => d.accept());
    await page.locator("#clear-session").click();
    await expect(page.locator("#choose")).toBeVisible();
    await cdp.send("HeapProfiler.collectGarbage");
    const after = await sample();
    console.log(
      JSON.stringify({ ms, zipBytes: zip.length, before, peak, after, rendererCount: ids.length }),
    );
    assert.deepEqual(await page.pageErrors(), []);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
