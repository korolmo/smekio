import { test, expect } from "./browser";
import { documentFile, download } from "./files";
import { PDFDocument } from "pdf-lib";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

async function geometry(bytes: Buffer) {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map(p => [p.getWidth(), p.getHeight(), p.getRotation().angle]);
}

test("оба инструмента принимают PDF до 32 МиБ включительно и сохраняют работу при отказе", async ({ page }, info) => {
  test.setTimeout(90000);
  const boundary = 32 * 1024 * 1024;
  mkdirSync(info.outputDir, { recursive: true });
  async function paddedPdf(size: number) {
    const doc = await PDFDocument.create();
    doc.addPage([200, 300]);
    doc.context.register(doc.context.stream(new Uint8Array(size)));
    return doc.save({ useObjectStreams: false });
  }
  const probeSize = boundary - 4096;
  const overhead = (await paddedPdf(probeSize)).length - probeSize;
  const paths: string[] = [];
  for (const delta of [-1, 0, 1]) {
    const path = info.outputPath(`boundary-${delta}.pdf`);
    const bytes = await paddedPdf(boundary + delta - overhead);
    expect(bytes.length).toBe(boundary + delta);
    writeFileSync(path, bytes);
    paths.push(path);
  }
  for (const route of ["pdf-merge", "pdf-split"]) {
    await page.goto("/#/" + route);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(route === "pdf-merge" ? "Объединить PDF" : "Разделить PDF");
    const file = page.locator("#file");
    for (const path of paths.slice(0, 2)) {
      await file.setInputFiles(path);
      await expect(page.locator("#documents li").last()).toContainText(path.split(/[\\/]/).at(-1)!);
      await expect(page.locator("#documents li").last()).toContainText("1 стр.", { timeout: 30000 });
      await expect(page.locator("#cancel")).toBeHidden();
      if (route === "pdf-merge") await page.locator("#clear").click();
    }
    await file.setInputFiles(paths[2]);
    await expect(page.locator("#error")).toContainText("32 МиБ");
    if (route === "pdf-split") await expect(page.locator("#documents li")).toContainText("boundary-0.pdf");
    else await expect(page.locator("#documents li")).toHaveCount(0);
  }
});
function zipFiles(bytes: Buffer) {
  const files: { name: string; bytes: Buffer }[] = [];
  for (let offset = 0; bytes.readUInt32LE(offset) === 0x04034b50;) {
    const size = bytes.readUInt32LE(offset + 18), nameLength = bytes.readUInt16LE(offset + 26);
    const start = offset + 30 + nameLength + bytes.readUInt16LE(offset + 28);
    files.push({ name: bytes.toString("utf8", offset + 30, offset + 30 + nameLength), bytes: bytes.subarray(start, start + size) });
    offset = start + size;
  }
  return files;
}

test("merge changes document order, retains an invalid row and resumes from workshop", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/pdf-merge");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Объединить PDF");
  const files = [await documentFile("one.pdf", [200, 300]), await documentFile("two.pdf", [400]),
    { name: "locked.pdf", mimeType: "application/pdf", buffer: readFileSync("tests/fixtures/encrypted.pdf") }];
  await page.locator("#file").setInputFiles(files);
  await expect(page.locator("#documents li").last()).toContainText("зашифрован");
  await expect(page.locator("#build")).toBeDisabled();
  await page.locator("#documents li").last().getByRole("button", { name: /Удалить/ }).click();
  await page.locator("#documents li").nth(1).getByRole("button", { name: /Выше/ }).click();
  await page.getByRole("link", { name: "Все инструменты" }).click();
  await page.getByRole("region", { name: "Документы", exact: true }).getByRole("button", { name: "Ещё действия · 4" }).click();
  await page.getByRole("link", { name: "Объединить PDF", exact: true }).click();
  await expect(page.locator("#documents li").first()).toContainText("two.pdf");
  await page.locator("#build").click();
  expect(await geometry(await download(page, page.locator("#save")))).toEqual([[400, 500, 0], [200, 300, 0], [300, 400, 90]]);
  await page.locator("#clear").click();
  await expect(page.locator("#documents li")).toHaveCount(0);
  await expect(page.locator("#save")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("split extracts one PDF, separate pages and ranges as ZIP", async ({ page }) => {
  await page.goto("/#/pdf-split");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Разделить PDF");
  await page.locator("#file").setInputFiles(await documentFile("source.pdf", [200, 300, 400, 500]));
  await expect(page.locator("#documents li")).toContainText("4 стр.");
  await page.locator("#ranges").fill("4-5");
  await expect(page.locator("#build")).toBeDisabled();
  await page.locator("#ranges").fill("1-2, 4");
  await page.locator("#build").click();
  expect(await geometry(await download(page, page.locator("#save")))).toEqual([[200, 300, 0], [300, 400, 90], [500, 600, 0]]);
  await page.locator("#mode").selectOption("pages");
  await expect(page.locator("#save")).toBeHidden();
  await page.locator("#build").click();
  const pages = zipFiles(await download(page, page.locator("#save")));
  expect(await Promise.all(pages.map(f => geometry(f.bytes)))).toEqual([[[200, 300, 0]], [[300, 400, 90]], [[500, 600, 0]]]);
  await page.locator("#mode").selectOption("ranges");
  await page.locator("#build").click();
  const ranges = zipFiles(await download(page, page.locator("#save")));
  expect(await Promise.all(ranges.map(f => geometry(f.bytes)))).toEqual([[[200, 300, 0], [300, 400, 90]], [[500, 600, 0]]]);
});

test("cancelled verification keeps input and can resume; reload clears local files", async ({ page }) => {
  await page.goto("/#/pdf-split");
  await expect(page.locator("#choose")).toBeVisible();
  const workerModule = /\/worker-[\w-]+\.js$/;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.context().route(workerModule, async route => {
    await gate;
    await route.continue().catch(() => {});
  });
  try {
    await page.locator("#file").setInputFiles(await documentFile("waiting.pdf", [200, 300]));
    await page.locator("#cancel").click();
    await expect(page.locator("#documents li")).toContainText("waiting.pdf");
    await expect(page.locator("#resume")).toBeVisible();
    await expect(page.locator("#status")).toContainText("отменена");
  } finally {
    release();
    await page.context().unroute(workerModule);
  }
  await page.locator("#resume").click();
  await expect(page.locator("#build")).toBeEnabled();
  await page.locator("#build").click();
  await expect(page.locator("#save")).toBeVisible();
  await page.getByRole("link", { name: "Все инструменты" }).click();
  await page.getByRole("region", { name: "Документы", exact: true }).getByRole("button", { name: "Ещё действия · 4" }).click();
  await page.getByRole("link", { name: "Разделить PDF", exact: true }).click();
  await expect(page.locator("#ranges")).toHaveValue("1-2");
  await expect(page.locator("#save")).toBeVisible();
  await page.reload();
  await expect(page.locator("#documents li")).toHaveCount(0);
  await expect(page.locator("#save")).toBeHidden();
});

test("document tools fit narrow and wide layouts with a long filename", async ({ page }) => {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ["pdf-merge", "pdf-split"]) {
      await page.goto("/#/" + route);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(route === "pdf-merge" ? "Объединить PDF" : "Разделить PDF");
      await expect(page.locator(width === 320 ? "#choose" : "#add")).toBeVisible();
      if (width === 320) await page.locator("#file").setInputFiles(await documentFile("оченьдлинноеимядокумента".repeat(5) + ".pdf", [300]));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const buttons = await page.locator("main button:visible").evaluateAll(items => items.map(b => b.getBoundingClientRect().height));
      expect(buttons.every(height => height >= 44)).toBe(true);
    }
  }
});

test("loaded documents have compact controls and correct limits", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/#/pdf-split");
  await expect(page.locator("#limits")).toContainText("Один PDF");
  const first = await documentFile("first.pdf", [200, 300]);
  await page.locator("#file").setInputFiles(first);
  await expect(page.locator("#documents li")).toContainText("2 стр.");
  await expect(page.locator("#drop")).toBeHidden();
  await expect(page.locator("#add")).toHaveText("Заменить PDF");
  await page.locator("#file").setInputFiles({ name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("bad") });
  await expect(page.locator("#error")).toContainText("Не удалось прочитать PDF");
  await expect(page.locator("#documents li")).toContainText("first.pdf");
  await page.locator("#file").setInputFiles(await documentFile("second.pdf", [400]));
  await expect(page.locator("#documents li")).toContainText("second.pdf");
  await expect(page.locator("#ranges")).toHaveValue("1");
  await page.locator("#clear").click();
  await expect(page.locator("#drop")).toBeVisible();
  await page.goto("/#/pdf-merge");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Объединить PDF");
  await page.locator("#file").setInputFiles(first);
  await expect(page.locator("#drop")).toBeHidden();
  await expect(page.locator("#add")).toHaveText("Добавить PDF");
  await expect(page.locator("#limits")).toContainText("20 документов");
  await expect(page.locator("#session")).toContainText("Файлы и результаты");
});
