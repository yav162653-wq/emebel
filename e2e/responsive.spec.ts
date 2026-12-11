import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("landing and language switcher remain usable on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/", { waitUntil: "domcontentloaded", timeout: 30_000 });

  await expect(page.locator("body")).not.toContainText("Application rendering failed");
  await page.getByTestId("button-language-switcher").click();
  await expect(page.getByTestId("button-language-switcher")).toBeVisible();
});

test("public and auth pages pass automated accessibility checks", async ({ page }) => {
  for (const path of ["/", "/login", "/register"]) {
    await page.goto(path);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations, `Accessibility violations on ${path}`).toEqual([]);
  }
});

test("public routes have no overflow and keep 44px touch targets across breakpoints", async ({ page }) => {
  const widths = [320, 375, 768, 1024, 1440];
  const routes = [
    "/",
    "/login",
    "/register",
    "/shop",
    "/product/3",
    "/checkout",
    "/account",
    "/settings/security",
    "/admin",
    "/wishlist",
  ];

  for (const width of widths) {
    await page.setViewportSize({ width, height: width <= 375 ? 780 : 900 });
    for (const route of routes) {
      await page.goto(route, { waitUntil: "domcontentloaded", timeout: 30_000 });
      await page.waitForTimeout(300);

      const layout = await page.evaluate(() => {
        const root = document.documentElement;
        const targets = Array.from(document.querySelectorAll<HTMLElement>(
          "button,a,input,select,textarea,[role='button']",
        ));
          const undersized = targets.flatMap((element) => {
          const rect = element.getBoundingClientRect();
            if (rect.width > 0
            && rect.height > 0
              && (rect.width < 44 || rect.height < 44)) {
              return [{
                tag: element.tagName.toLowerCase(),
                testId: element.getAttribute("data-testid"),
                text: element.textContent?.trim().slice(0, 80) ?? "",
                width: Math.round(rect.width),
                height: Math.round(rect.height),
              }];
            }
            return [];
          });

        return {
          overflow: root.scrollWidth > root.clientWidth,
            undersized,
        };
      });

      expect(layout.overflow, `${route} overflows at ${width}px`).toBe(false);
      expect(
        layout.undersized.length,
        `${route} has undersized targets at ${width}px: ${JSON.stringify(layout.undersized)}`,
      ).toBe(0);
    }
  }
});

test("language switching updates the document and visible UI", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const switcher = page.getByTestId("button-language-switcher");
  for (let index = 0; index < await switcher.count(); index += 1) {
    const candidate = switcher.nth(index);
    if (await candidate.isVisible()) {
      await candidate.click();
      await page.waitForTimeout(300);
      break;
    }
  }
  await expect(page.getByTestId("lang-option-uz")).toBeVisible();
  await page.getByTestId("lang-option-uz").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "uz");

  for (let index = 0; index < await switcher.count(); index += 1) {
    const candidate = switcher.nth(index);
    if (await candidate.isVisible()) {
      await candidate.click();
      await page.waitForTimeout(300);
      break;
    }
  }
  await expect(page.getByTestId("lang-option-en")).toBeVisible();
  await page.getByTestId("lang-option-en").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});
