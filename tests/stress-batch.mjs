import { chromium, expect } from "@playwright/test";
import { preview } from "vite";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import os from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
// Windows, после npm run build. --disk исключает передачу 30 буферов через Playwright.
const disk = process.argv.includes("--disk");
const cycles = Number(process.env.SMEKIO_CYCLES ?? 3);
assert(Number.isSafeInteger(cycles) && cycles > 0);
const server = await preview({ preview: { host: "127.0.0.1", port: 4370, strictPort: true } });
try {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage(),
      cdp = await page.context().newCDPSession(page),
      system = await browser.newBrowserCDPSession();
    await page.goto(server.resolvedUrls.local[0] + "#/compress");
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
      const jpeg = c.toDataURL("image/jpeg", 0.98).split(",")[1];
      c.width = c.height = 0;
      return jpeg;
    });
    const buffer = Buffer.from(data, "base64"),
      files = Array.from({ length: 30 }, (_, i) => ({
        buffer,
        name: i + ".jpg",
        mimeType: "image/jpeg",
      }));
    const dir = resolve("test-results", "stress-batch");
    if (disk) {
      await mkdir(dir, { recursive: true });
      for (const file of files) await writeFile(resolve(dir, file.name), file.buffer);
    }
    const input = disk ? files.map((f) => resolve(dir, f.name)) : files;
    console.log(
      JSON.stringify({
        windows: os.release(),
        cpu: os.cpus()[0].model,
        gib: Math.round(os.totalmem() / 2 ** 30),
        chrome: browser.version(),
        node: process.version,
        disk,
        cycles,
        jpegBytes: buffer.length,
        units: ["rendererWorkingSetMiB", "jsUsedMiB"],
      }),
    );
    // Один процесс измерений на прогон. Не блокируем Playwright запуском PowerShell на каждую точку.
    const meter = spawn("powershell.exe", ["-NoProfile", "-Command", `
      while ($line = [Console]::ReadLine()) {
        $items = @(Get-Process -Id ([int[]]$line.Split(',')) -ErrorAction SilentlyContinue)
        [Console]::WriteLine(($items | Measure-Object WorkingSet64 -Sum).Sum)
      }`], { windowsHide: true, stdio: ["pipe", "pipe", "inherit"] });
    const lines = createInterface({ input: meter.stdout })[Symbol.asyncIterator]();
    const counts = new Set();
    async function sample() {
      const { processInfo } = await system.send("SystemInfo.getProcessInfo");
      const ids = processInfo.filter((p) => p.type === "renderer").map((p) => p.id);
      assert(ids.length);
      counts.add(ids.length);
      meter.stdin.write(ids.join(",") + "\n");
      const [{ usedSize }, { value }] = await Promise.all([
        cdp.send("Runtime.getHeapUsage"), lines.next(),
      ]);
      assert(Number(value) > 0, "Нет данных WorkingSet64");
      return [Math.round(Number(value) / 2 ** 20), +(usedSize / 2 ** 20).toFixed(1)];
    }
    async function collected() {
      await cdp.send("HeapProfiler.collectGarbage");
      return sample();
    }
    async function measure(action) {
      const start = performance.now();
      let done = false;
      const peak = [0, 0];
      let points = 0;
      const poll = async () => {
        do {
          const point = await sample();
          point.forEach((v, i) => (peak[i] = Math.max(v, peak[i])));
          points++;
          if (!done) await delay(100);
        } while (!done);
      };
      const run = async () => {
        try {
          await action();
          return Math.round(performance.now() - start);
        } finally {
          done = true;
        }
      };
      const [ms] = await Promise.all([run(), poll()]);
      const end = await sample();
      end.forEach((v, i) => (peak[i] = Math.max(v, peak[i])));
      return { ms, peak, end, points: points + 1 };
    }
    try {
      let digest;
      await page.locator('[data-mode="manual"]').click();
      console.log(JSON.stringify({ before: await collected() }));
      for (let cycle = 1; cycle <= cycles; cycle++) {
        if (cycle > 1) {
          await page.goBack();
          await expect(page.locator("#batchList li")).toHaveCount(0);
          await page.locator('[data-mode="manual"]').click();
        }
        const load = await measure(async () => {
          await page.locator("#file").setInputFiles(input);
          await expect(page.locator("#batchList li")).toHaveCount(30);
        });
        const compress = await measure(async () => {
          await page.locator("#batchApply").click();
          await page.locator("#batchZip[href]").waitFor({ state: "visible", timeout: 180000 });
          await expect(page.locator("#batchList [href][download]")).toHaveCount(30);
          await expect(page.locator("#batchList li[data-state=ready]")).toHaveCount(30);
        });
        let zipBytes;
        const download = await measure(async () => {
          const [d] = await Promise.all([
            page.waitForEvent("download"),
            page.locator("#batchZip").click(),
          ]);
          const zip = await readFile(await d.path());
          await d.delete();
          zipBytes = zip.length;
          assert(!zip.includes(buffer));
          assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
          assert.equal(zip.readUInt16LE(zip.length - 12), 30);
          const hash = createHash("sha256").update(zip).digest("hex");
          digest ??= hash;
          assert.equal(hash, digest);
        });
        const transfer = await measure(async () => {
          await page.locator("#batchPdf").click();
          await expect(page.locator("#selection-info")).toContainText("30 из 30");
          await page.locator("#send-pdf").click();
          await expect(page.locator("#pages li[data-state=ready]")).toHaveCount(30, { timeout: 60000 });
          await expect(page.locator("#build")).toBeEnabled();
        });
        page.once("dialog", (d) => d.accept());
        await page.locator("#clear-session").click();
        await expect(page.locator("#pages li")).toHaveCount(0);
        await expect(page.locator("#choose")).toBeVisible();
        const after = await collected();
        console.log(JSON.stringify({ cycle, load, compress, download, transfer, zipBytes, digest, after }));
        assert.deepEqual(await page.pageErrors(), []);
      }
      await delay(5000);
      console.log(JSON.stringify({ after5s: await collected(), rendererCounts: [...counts] }));
    } finally {
      meter.stdin.end();
    }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
