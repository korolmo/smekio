import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { preview } from "vite";
const server = await preview({ preview: { host: "127.0.0.1", port: 4369, strictPort: true } });
function oriented(jpeg, o) {
  const app = Buffer.from(
    "ffe1002245786966000049492a0008000000010012010300010000000100000000000000",
    "hex",
  );
  app.writeUInt16LE(o, 28);
  return {
    name: "private-name-" + o + ".jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.concat([
      jpeg.subarray(0, 2),
      app,
      jpeg.subarray(2),
      Buffer.from("PRIVATE_SOURCE_TAG"),
    ]),
  };
}
function verifyCorners(pdf, n, expected) {
  const ppm = execFileSync("pdftoppm", [
    "-f",
    String(n),
    "-l",
    String(n),
    "-singlefile",
    "-scale-to",
    "297",
    pdf,
  ]);
  const header = /^P6\s+(\d+) (\d+)\s+255\s/.exec(ppm.toString("latin1", 0, 40));
  const w = Number(header[1]),
    h = Number(header[2]);
  assert.equal(w > h, n <= 4, "Orientation " + n);
  const colors = [
    [0.25, 0.25],
    [0.75, 0.25],
    [0.25, 0.75],
    [0.75, 0.75],
  ].map(([x, y]) => {
    const i = header[0].length + 3 * (Math.floor(y * h) * w + Math.floor(x * w));
    const rgb = [...ppm.subarray(i, i + 3)].map((v) => (v > 128 ? 1 : 0)).join("");
    return ["100", "010", "001", "110"].indexOf(rgb);
  });
  assert.deepEqual(colors, expected, "EXIF " + n);
}
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
    const errors = [];
    p.setDefaultTimeout(15000);
    await p.goto(server.resolvedUrls.local[0] + "#/photo-pdf");
    await p.locator("#choose").waitFor();
    await p.evaluate(() => document.fonts.ready.then(() => true));
    await p.waitForLoadState("networkidle");
    p.on("request", (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    p.on("pageerror", (e) => errors.push(e.message));
    const el = (s) => p.locator(s),
      click = (s) => el(s).click(),
      input = (files) => el("#file").setInputFiles(files);
    const clear = async () => {
      await click("#clear");
      await click("#confirmClear");
    };
    const download = async () => {
      await click("#build");
      const [file] = await Promise.all([p.waitForEvent("download"), click("#save")]);
      return file.path();
    };
    const sources = await p.evaluate(() => {
      const c = document.createElement("canvas"),
        g = c.getContext("2d");
      const get = (type = "image/jpeg") => c.toDataURL(type, 0.95).split(",")[1];
      c.width = 120;
      c.height = 80;
      ["red", "lime", "blue", "yellow"].forEach((color, i) => {
        g.fillStyle = color;
        g.fillRect((i % 2) * 60, Math.floor(i / 2) * 40, 60, 40);
      });
      const jpeg = get();
      g.clearRect(0, 0, 20, 20);
      const webp = get("image/webp");
      c.width = 3000;
      c.height = 2000;
      g.fillStyle = "green";
      g.fillRect(0, 0, c.width, c.height);
      return { jpeg, webp, large: get() };
    });
    const jpeg = Buffer.from(sources.jpeg, "base64");
    const files = Array.from({ length: 8 }, (_, i) => oriented(jpeg, i + 1));
    await input(files);
    const pdf = await download(),
      bytes = await readFile(pdf);
    for (const key of ["Exif\0", "private-name", "PRIVATE_SOURCE_TAG"])
      assert(!bytes.includes(key), key);
    const wanted = [
      [0, 1, 2, 3],
      [1, 0, 3, 2],
      [3, 2, 1, 0],
      [2, 3, 0, 1],
      [0, 2, 1, 3],
      [2, 0, 3, 1],
      [3, 1, 2, 0],
      [1, 3, 0, 2],
    ];
    wanted.forEach((v, i) => verifyCorners(pdf, i + 1, v));
    console.log("PASS EXIF 1–8, corners and metadata");
    await clear();
    await input([files[0], files[1], files[3]]);
    await el("#build:enabled").waitFor();
    await el("#pages li").nth(1).getByRole("button", { name: /Выше/ }).press("Enter");
    assert(
      await el("#pages li")
        .first()
        .evaluate((li) => li.contains(document.activeElement)),
    );
    assert.match(await el("#announce").textContent(), /страница 1 из 3/);
    const rotate = el("#pages li")
      .nth(1)
      .getByRole("button", { name: /Повернуть/ });
    await rotate.click();
    await rotate.click();
    const reordered = await download();
    assert.match(execFileSync("pdfinfo", [reordered], { encoding: "utf8" }), /Pages:\s+3/);
    for (const [i, index] of [1, 2, 3].entries()) {
      verifyCorners(reordered, i + 1, wanted[index]);
      await el("#pages li")
        .nth(i)
        .getByRole("button", { name: /Посмотреть/ })
        .click();
      const colors = await el("#view img").evaluate((img) => {
        const c = document.createElement("canvas"),
          g = c.getContext("2d");
        g.drawImage(img, 0, 0, 120, 80);
        return [
          [30, 20],
          [90, 20],
          [30, 60],
          [90, 60],
        ].map(([x, y]) => {
          const [r, gc, b] = g.getImageData(x, y, 1, 1).data;
          return b > 128 ? 2 : r > 128 ? (gc > 128 ? 3 : 0) : 1;
        });
      });
      assert.deepEqual(colors, wanted[index]);
      await click("#close");
    }
    console.log("PASS 3 pages, focus, spoken order, manual rotation and JPEG preview vs PDF");
    await clear();
    const webp = {
      mimeType: "image/webp",
      name: "прозрачность.webp",
      buffer: Buffer.from(sources.webp, "base64"),
    };
    await input([webp]);
    await el("#accept").check();
    await input([webp]);
    await el("#pages li[data-state=ready]").nth(1).waitFor();
    assert(!(await el("#accept").isChecked()));
    await el("#accept").check();
    await download();
    await clear();
    await input([{ ...files[0], buffer: Buffer.alloc(20 * 1024 * 1024 + 1) }]);
    await el("[data-state=error]").waitFor();
    assert.match(await el("#pages").innerText(), /20 МиБ/);
    await clear();
    await input(files);
    await el("#build:enabled").waitFor();
    await p.evaluate(() => {
      const original = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (cb) {
        HTMLCanvasElement.prototype.toBlob = original;
        cb(null);
      };
    });
    await click("#build");
    await el("[data-state=error]").waitFor();
    assert(await el("#save").isHidden());
    await p.getByRole("button", { name: /Повторить/ }).click();
    await el("#pages li[data-state=ready]").nth(7).waitFor();
    await p.evaluate(() => {
      const original = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (cb, ...args) {
        HTMLCanvasElement.prototype.toBlob = original;
        original.call(
          this,
          (blob) => {
            window.finishPage = () => cb(blob);
          },
          ...args,
        );
      };
    });
    await click("#build");
    await p.waitForFunction(() => window.finishPage);
    await click("#cancel");
    await p.evaluate(() => window.finishPage());
    await el("#build:enabled").waitFor();
    assert(await el("#save").isHidden());
    assert.equal(await el("#pages li").count(), 8);
    // Grow the first two encoded images to just over the temporary data limit.
    await p.evaluate(() => {
      const original = HTMLCanvasElement.prototype.toBlob;
      let count = 0;
      HTMLCanvasElement.prototype.toBlob = function (cb, ...args) {
        count++;
        if (count === 2) HTMLCanvasElement.prototype.toBlob = original;
        original.call(
          this,
          (blob) =>
            cb(
              new Blob([blob, new Uint8Array(33554432 - blob.size + (count - 1))], {
                type: blob.type,
              }),
            ),
          ...args,
        );
      };
    });
    await click("#build");
    await el("#error").waitFor();
    assert.match(await el("#error").innerText(), /Страница 2.*64 МиБ/);
    assert.equal(await el("#pages li[data-state=ready]").count(), 8);
    assert(!(await el("#save").getAttribute("href")));
    await download();
    await clear();
    console.log("PASS WebP, 20 MiB + 1, failed encoder, retry, late callback");
    const large = Buffer.from(sources.large, "base64");
    const many = Array.from({ length: 30 }, (_, i) => ({
      name: "Большое фото " + i + ".jpg",
      mimeType: "image/jpeg",
      buffer: large,
    }));
    await input(many);
    await click("#cancel");
    await el("#resume").waitFor();
    assert.equal(await el("#pages li").count(), 30);
    const cdp = await p.context().newCDPSession(p);
    await cdp.send("Performance.enable");
    const heap = async () =>
      (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "JSHeapUsedSize")
        .value;
    await cdp.send("HeapProfiler.collectGarbage");
    const before = await heap();
    let peak = before;
    const timer = setInterval(async () => {
      try {
        peak = Math.max(peak, await heap());
      } catch {}
    }, 150);
    timer.unref();
    const start = performance.now();
    await click("#resume");
    const batch = await download();
    assert.match(execFileSync("pdfinfo", [batch], { encoding: "utf8" }), /Pages:\s+30/);
    assert((await readFile(batch)).includes("/Width 2449 /Height 1632"));
    await clear();
    clearInterval(timer);
    await cdp.send("HeapProfiler.collectGarbage");
    console.log(
      "JS heap MiB before resume / sampled peak / after clear, excluding native buffers:",
      [before, peak, await heap()].map((x) => (x / 1048576).toFixed(1)),
    );
    await cdp.detach();
    assert.equal(await el("#pages li").count(), 0);
    assert(!(await el("#save").getAttribute("href")));
    assert(!(await p.evaluate(() => JSON.stringify(localStorage).includes("private-name"))));
    await p.evaluate(
      async (bytes) => {
        const transfer = new DataTransfer();
        transfer.items.add(
          new File([Uint8Array.from(bytes)], "x".repeat(140) + ".png", { type: "image/png" }),
        );
        document.dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, cancelable: true }));
      },
      [...files[0].buffer],
    );
    await el("#build:enabled").waitFor();
    await p.evaluate(
      (bytes) => {
        const transfer = new DataTransfer();
        transfer.items.add(
          new File([Uint8Array.from(bytes)], "вставка.jpg", { type: "image/jpeg" }),
        );
        document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer }));
      },
      [...files[1].buffer],
    );
    await el("#pages li[data-state=ready]").nth(1).waitFor();
    await p.setViewportSize({ width: 320, height: 568 });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await download();
    console.log("PASS 64 MiB + 1 in second page, retry, drop, paste, long filename");
    assert.deepEqual(errors, []);
    console.log(
      "PASS 30 × 6 MP, cancelled preparation, resumed, JPEG 2449 × 1632, cleanup, no HTTP;",
      Math.round(performance.now() - start),
      "ms",
    );
  } finally {
    await b.close();
  }
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => server.close());
