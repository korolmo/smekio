import { test, expect } from "./browser";

test("из редактора в каталог и обратно", async ({ page }) => {
  await page.goto("/#/measure");
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveText("Размеры на фото");
  await page.getByRole("link", { name: "Все инструменты", exact: true }).click();
  await expect(page).toHaveURL(/#\/tools$/);
  await expect(title).toHaveText("Все инструменты");
  await page.getByRole("link", { name: "Размеры на фото", exact: true }).click();
  await expect(page).toHaveURL(/#\/measure$/);
  await expect(title).toHaveText("Размеры на фото");
});

test("каталог не загружает редактор, неизвестный путь исправляется", async ({ page }) => {
  const assets: string[] = [];
  page.on("request", (r) => assets.push(r.url()));
  await page.goto("/#/unknown");
  await expect(page).toHaveURL(/#\/tools$/);
  await expect(page.locator("h1:visible")).toBeFocused();
  await expect(page.getByRole("alert")).toContainText("недоступен");
  const initial = assets.slice();
  await page.getByRole("link", { name: "Размеры на фото", exact: true }).click();
  await expect(page).toHaveTitle(/Размеры на фото/);
  const added = assets.filter((url) => !initial.includes(url));
  expect(added.some((url) => url.endsWith(".js"))).toBe(true);
  expect(added.some((url) => url.endsWith(".css"))).toBe(true);
});
test("возврат сохраняет подпись и ввод, Escape в каталоге не меняет фото", async ({ page }) => {
  await page.goto("/#/measure");
  const png = await page.evaluate(() => document.createElement("canvas").toDataURL().split(",")[1]);
  await page
    .locator("#file")
    .setInputFiles({ name: "a.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.locator("#keyboard-add").click();
  await page.locator("#value").fill("94");
  await page.locator("#value").press("Enter");
  await page.locator("#edit").click();
  await page.locator("#value").fill("95");
  for (let n = 0; n < 10; n++) {
    await page.getByRole("link", { name: "Все инструменты", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Все инструменты");
    await page.keyboard.press("Escape");
    await page.goBack();
    await expect(page.locator("#value")).toHaveValue("95");
  }
  await page.goForward();
  await expect(page).toHaveTitle(/Все инструменты/);
  await page.goBack();
  await page.locator("#cancel").click();
  await expect(page.getByRole("button", { name: "94 см" })).toBeVisible();
});

test("главная открывает мастерскую и четыре рабочих ссылки", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Все инструменты");
  await expect(page.locator("article a")).toHaveCount(4);
  await expect(page.getByText("В разработке")).toHaveCount(1);
});
