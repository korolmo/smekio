import { test, expect } from "./browser";
import { documentFile, download, picture } from "./files";
import { readdirSync, readFileSync } from "node:fs";
const assets = readdirSync("dist/assets");
const allowed = new Set(["/", "/index.html", ...assets.map((x) => "/assets/" + x)]);
for (const [id, title] of [
  ["tools", "Все инструменты"],
  ["compress", "Сжать фото"],
  ["photo-pdf", "Фото в PDF"],
  ["measure", "Размеры на фото"],
  ["resize", "Изменить размер и формат"],
  ["hide", "Скрыть данные"],
  ["scanner", "Сканер"],
  ["pdf-merge", "Объединить PDF"],
  ["pdf-split", "Разделить PDF"],
]) {
  test("статический вход, reload, приватность " + id, async ({ page, context }, info) => {
    test.setTimeout(45000);
    const local = new URL(info.project.use.baseURL!).origin;
    const blocked: string[] = [],
      requests: string[] = [];
    await context.route("**/*", (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (["blob:", "data:"].includes(url.protocol)) return route.continue();
      if (
        request.method() !== "GET" ||
        url.origin !== local ||
        url.search ||
        !allowed.has(url.pathname)
      ) {
        blocked.push(url.href);
        return route.abort();
      }
      requests.push(url.pathname);
      return route.continue();
    });
    page.on("websocket", (ws) => blocked.push(ws.url()));
    await page.goto("/#/" + id);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    expect(requests.some((r) => r.includes("lighthouse"))).toBe(false);
    const modules = new Set(requests.filter((p) => p.includes("/screen-") && p.endsWith(".js")));
    expect(modules.size).toBe(id === "tools" ? 0 : 1);
    if (id === "tools") {
      await page.getByRole("link", { name: "Сжать фото", exact: true }).click();
      await expect(page.locator("#choose")).toBeVisible();
    }
    await page.waitForLoadState("networkidle");
    requests.length = 0;
    const readyPdf = id === "pdf-merge" || id === "pdf-split";
    if (readyPdf) {
      const files = [await documentFile("PRIVATE_SOURCE.pdf", [200, 300])];
      if (id === "pdf-merge") files.push(await documentFile("PRIVATE_SECOND.pdf", [400]));
      await page.locator("#file").setInputFiles(files);
      await page.locator("#build").click();
      expect((await download(page, page.locator("#save"))).subarray(0, 4).toString()).toBe("%PDF");
    } else {
      const file = await picture(page, 320, 200, "red", "PRIVATE_SOURCE.png");
      file.buffer = Buffer.concat([file.buffer, Buffer.from("PRIVATE_TAG")]);
      await page.locator("#file").setInputFiles(file);
      if (id === "measure") {
        await page.locator("#save").click();
        expect((await download(page, page.locator("#download"))).readUInt16BE()).toBe(0xffd8);
      } else if (id === "scanner") {
        await page.locator("#rectify").click();
        await expect(page.locator("#send-pdf")).toBeVisible();
      } else if (id === "hide") {
        const area = page.getByRole("application");
        for (const key of ["Home", "Enter", "End", "Enter"]) await area.press(key);
        await page.locator("#apply").click();
        const png = await download(page, page.locator("#save"));
        expect(png.includes(Buffer.from("PRIVATE"))).toBe(false);
      } else if (id === "photo-pdf") {
        await page.locator("#build").click();
        expect((await download(page, page.locator("#save"))).subarray(0, 4).toString()).toBe("%PDF");
      } else {
        await page.locator("#apply").click();
        expect((await download(page, page.locator("#save"))).equals(file.buffer)).toBe(true);
      }
    }
    if (readyPdf) expect(requests.every(path => /^\/assets\/worker-[\w-]+\.js$/.test(path))).toBe(true);
    else expect(requests).toEqual([]);
    expect(blocked).toEqual([]);
    expect(page.url()).not.toContain("PRIVATE");
    const storage = await context.storageState({ indexedDB: true });
    expect(storage.cookies).toEqual([]);
    expect(storage.origins).toHaveLength(1);
    expect(storage.origins[0].localStorage.map((v) => v.name)).toEqual(["smekio.preferences.v1"]);
    expect(JSON.stringify(storage)).not.toContain("PRIVATE");
    expect(
      await page.evaluate(async () => [
        history.state,
        sessionStorage.length,
        (await caches.keys()).length,
        (await navigator.serviceWorker.getRegistrations()).length,
      ]),
    ).toEqual([id === "tools" ? { n: 1 } : null, 0, 0, 0]);
  });
}
test("состав сборки и граф импортов", async () => {
  expect(readdirSync("dist").sort()).toEqual(["Manrope-OFL.txt", "PDF-LICENSES.txt", "assets", "index.html"]);
  for (const name of ["../index.html", ...assets.filter((f) => /\.(css|js)$/.test(f))]) {
    const body = readFileSync("dist/assets/" + name, "utf8");
    expect(body).not.toMatch(
      /@vite\/client|openCompressedPhoto|legacyOpen|iframe|127\.0\.0\.1|\/docs\/|\/reference\/|\.spec\.ts/,
    );
    for (const match of body.matchAll(/(?:\.\/|\/assets\/)([\w-]+\.(?:png|js|css|ttf))/g))
      expect(assets).toContain(match[1]);
  }
});

test("ошибка загрузки инструмента и повтор без потери работы", async ({ page }) => {
  await page.goto("/#/tools");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Все инструменты");
  const modulePath = /\/screen-[\w-]+\.js$/;
  await page.route(modulePath, (r) => r.abort());
  await page.getByRole("link", { name: "Размеры на фото", exact: true }).click();
  await expect(page.locator("#notice")).toContainText("Не удалось");
  await page.unroute(modulePath);
  await page.getByRole("button", { name: "Повторить" }).click();
  await expect(page.locator("#start")).toBeVisible();
});
