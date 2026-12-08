import { test, expect } from "@playwright/test";

test("Tour checks persist across reloads and stay in the selected mode", async ({ page }) => {
  await page.goto("/");
  async function story() {
    await page.getByRole("button", { name: "Quest Navigator" }).click();
    await page.getByRole("button", { name: "Story", exact: true }).click();
  }
  await story();
  const first = page.getByRole("checkbox", { name: "Escape Ground Zero", exact: true });
  await first.check();
  await page.reload();
  await story();
  await expect(first).toBeChecked();
  await page.getByRole("button", { name: "PVE", exact: true }).click();
  await expect(first).not.toBeChecked();
  await page.getByRole("button", { name: "PVP", exact: true }).click();
  await first.uncheck();
  await page.getByPlaceholder("Search chapters and objectives").fill("Boreas");
  await page.getByRole("button", { name: /Boreas/ }).click();
  await expect(page.getByRole("heading", { name: /If you kept the Armored case/i }).first()).toBeVisible();
});

test("quest items, desktop and compact overlay share mode-specific cached quotes", async ({ page, context }) => {
  const id = "5734758f24597738025ee253";
  let downloads = 0;
  await context.route("https://json.tarkov.dev/**", async (route) => {
    const url = new URL(route.request().url());
    const [, mode, feed] = url.pathname.split("/");
    const data =
      feed === "items"
        ? {
            fleaMarket: { enabled: true },
            items: {
              [id]: {
                id,
                name: "name",
                shortName: "short",
                normalizedName: "golden-neck-chain",
                width: 1,
                height: 1,
                types: [],
                lastLowPrice: mode === "pve" ? 22000 : 18000,
                avg24hPrice: 17000,
                lastScan: "2026-12-01T10:00:00Z",
                sellToTrader: [],
              },
            },
          }
        : feed === "items_en"
          ? { name: "Golden neck chain", short: "GoldChain" }
          : {};
    downloads++;
    await route.fulfill({ json: { data }, headers: { "access-control-allow-origin": "*" } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Quest navigator" }).click();
  await page.getByPlaceholder("Search quests, traders, objectives").fill("Chumming");
  await page.locator(".quest-expand").first().click();
  await page.getByRole("button", { name: "Golden neck chain", exact: true }).first().click();
  await expect(page.getByRole("region", { name: "Selected item" })).toContainText("18,000");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Quest navigator" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Item prices" }).click();
  await page.getByLabel("Search item names").fill("goldchain");
  await page.getByRole("button", { name: /Golden neck chain/ }).click();
  await expect(page.getByRole("region", { name: "Selected item" })).toContainText("18,000");
  await page.getByLabel("Market mode").selectOption("pve");
  await expect(page.getByRole("region", { name: "Selected item" })).toContainText("22,000");
  const overlay = await context.newPage();
  await overlay.setViewportSize({ width: 300, height: 300 });
  await overlay.goto("/overlay.html");
  await overlay.getByRole("button", { name: "Item prices" }).click();
  await expect(overlay.getByLabel("Search item names")).toBeFocused();
  await overlay.getByLabel("Market mode").selectOption("pve");
  await overlay.getByLabel("Search item names").fill("GoldChain");
  await overlay.getByRole("button", { name: /Golden neck chain/ }).press("Enter");
  await expect(overlay.getByRole("region", { name: "Selected item" })).toContainText("22,000");
  expect(downloads).toBe(6);
  await overlay.keyboard.press("Escape");
  await expect(overlay.getByRole("dialog")).toHaveCount(0);
  await overlay.clock.setFixedTime(new Date(Date.now() + 16 * 60 * 1000));
  await context.unroute("https://json.tarkov.dev/**");
  await context.route("https://json.tarkov.dev/**", (route) => route.abort());
  await overlay.getByRole("button", { name: "Item prices" }).click();
  await expect(overlay.getByText(/Offline · cached/)).toBeVisible();
});
