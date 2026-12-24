import { test, expect } from "./browser";
import { download, picture } from "./files";
import { writeFile, readFile } from "node:fs/promises";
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
