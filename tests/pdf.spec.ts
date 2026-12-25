import { test, expect } from "./browser";
import { download, picture } from "./files";
import { PDFDocument } from "pdf-lib";
import { writeFile, readFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
test("три страницы A4, порядок, поворот, поля и точный PDF после возврата", async ({
  page,
}, info) => {
  await page.goto("/#/photo-pdf");
  await expect(page.locator("h1:visible")).toHaveText("Фото в PDF");
  const files = await Promise.all(
    ["red", "blue", "lime"].map((c) => picture(page, 300, 200, c, c + ".png")),
  );
  await page.locator("#file").setInputFiles(files);
  await page.getByRole("button", { name: "Выше, страница 3" }).click();
  await page.getByRole("button", { name: "Повернуть, страница 1" }).click();
  await page.locator("#build").click();
  const pdf = await download(page, page.locator("#save"));
  await expect(page.locator("#compatibility")).toBeHidden();
  const path = info.outputPath("pages.pdf");
  await writeFile(path, pdf);
  const meta = execFileSync("pdfinfo", [path], { encoding: "utf8" });
  expect(meta).toMatch(/Pages:\s+3/);
  expect(meta).toContain("A4");
  const prefix = info.outputPath("page");
  execFileSync("pdftoppm", ["-r", "25.4", path, prefix]);
  for (let i = 1; i <= 3; i++) {
    const ppm = await readFile(prefix + "-" + i + ".ppm");
    const [header, w, h] = /^P6\s+(\d+) (\d+)\s+255\s/.exec(ppm.subarray(0, 40).toString("ascii"))!;
    expect(Number(w) > Number(h)).toBe(i !== 1);
    const mid = header.length + (Math.floor(+h / 2) * +w + Math.floor(+w / 2)) * 3;
    expect(ppm[mid + i - 1]).toBeGreaterThan(240);
    expect([...ppm.subarray(header.length, header.length + 3)]).toEqual([255, 255, 255]);
  }
  await page.locator("header a").first().click();
  await page.goBack();
  expect((await download(page, page.locator("#save"))).equals(pdf)).toBe(true);
});

test("крупный PDF остаётся доступен, страницы сохранены, дальнейшие операции объяснены", async ({ page }, info) => {
  test.setTimeout(120000);
  await page.goto("/#/photo-pdf");
  const { data, pageCount } = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = c.height = 2000;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(2000, 2000);
    let seed = 123456;
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      img.data[i] = seed >>> 24;
      img.data[i + 1] = seed >>> 16;
      img.data[i + 2] = seed >>> 8;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const url = c.toDataURL("image/jpeg", 0.95);
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    // У браузеров разные JPEG-кодеки. Подбираем число страниц с запасом
    // над 32 МиБ и под ограничением сборки 64 МиБ.
    const encoded = await new Promise<Blob | null>(resolve => c.toBlob(resolve, "image/jpeg", 0.92));
    if (!encoded) throw Error("Не удалось подготовить тестовый JPEG");
    return { data: url.split(",")[1], pageCount: Math.ceil(36 * 1024 * 1024 / encoded.size) };
  });
  const buffer = Buffer.from(data, "base64");
  await mkdir(info.outputDir, { recursive: true });
  const paths = Array.from({ length: pageCount }, (_, i) => info.outputPath(`${i + 1}.jpg`));
  for (const path of paths) await writeFile(path, buffer);
  await page.locator("#file").setInputFiles(paths);
  await page.locator("#build").click({ timeout: 60000 });
  const save = page.locator("#save");
  await expect(save).toBeVisible({ timeout: 60000 });
  const pdf = await download(page, save);
  expect(pdf.length).toBeGreaterThan(32 * 1024 * 1024);
  expect((await PDFDocument.load(pdf)).getPageCount()).toBe(pageCount);
  await expect(page.locator("#compatibility")).toContainText(/32 МиБ.*Объединить PDF.*Разделить PDF/);
  await expect(page.locator("#compatibility")).toContainText(/частями/);
  await expect(page.locator("#compatibility")).toBeVisible();
  await expect(page.locator("#pages li")).toHaveCount(pageCount);
  const pdfPath = info.outputPath("large.pdf");
  await writeFile(pdfPath, pdf);
  await page.getByRole("link", { name: "Все инструменты" }).click();
  await page.getByRole("button", { name: "Все 13 инструментов" }).click();
  for (const id of ["pdf-merge", "pdf-split"]) {
    await page.locator(`article a[href="#/${id}"]`).click();
    await page.locator("#file").setInputFiles(pdfPath);
    await expect(page.locator("#error")).toContainText("32 МиБ");
    await expect(page.locator("#error")).toContainText("частями");
    await page.getByRole("link", { name: "Все инструменты" }).click();
  }
  await page.getByRole("link", { name: "Фото в PDF", exact: true }).click();
  await expect(page.locator("#pages li")).toHaveCount(pageCount);
  expect((await download(page, save)).equals(pdf)).toBe(true);
});
