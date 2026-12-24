import { test as base, expect } from "@playwright/test";

export const test = base.extend({
  page: async ({ page }, use) => {
    await use(page);
    expect(await page.pageErrors()).toEqual([]);
  },
});

export { expect, type Page } from "@playwright/test";
