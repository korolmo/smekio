import type { Page, Locator } from "@playwright/test";
import { readFile } from "node:fs/promises";
export async function picture(
  page: Page,
  w = 300,
  h = 200,
  color = "red",
  name = "кадр.png",
  type = "image/png",
) {
  const data = await page.evaluate(
    ({ w, h, color, type }) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d")!;
      g.fillStyle = color;
      g.fillRect(0, 0, w, h);
      return c.toDataURL(type).split(",")[1];
    },
    { w, h, color, type },
  );
  return { name, mimeType: type, buffer: Buffer.from(data, "base64") };
}
export async function download(page: Page, button: Locator) {
  const [item] = await Promise.all([page.waitForEvent("download"), button.click()]);
  return readFile(await item.path());
}

import { PDFDocument, degrees, StandardFonts } from "pdf-lib";
export async function documentFile(name: string, widths: number[]) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const width of widths) {
    const page = doc.addPage([width, width + 100]);
    page.setRotation(degrees(width === 300 ? 90 : 0));
    page.drawText(`Page ${width}`, { font, x: 10, y: 30 });
  }
  return { name, mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
}
