import { expect, test } from "@playwright/test";

const locales = [
  { code: "en", login: "Welcome back", register: "Create account", emptyCart: "Your bag is empty", accessDenied: "Access Denied" },
  { code: "uz", login: "Xush kelibsiz", register: "Hisob yaratish", emptyCart: "Savatingiz bo'sh", accessDenied: "Kirish taqiqlangan" },
  { code: "ru", login: "С возвращением", register: "Создать аккаунт", emptyCart: "Корзина пуста", accessDenied: "Доступ запрещён" },
];

for (const locale of locales) {
  test(`smoke pages render in ${locale.code}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript((language) => {
      localStorage.setItem("space_lang", language);
    }, locale.code);

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("html")).toHaveAttribute("lang", locale.code);
    await expect(page.getByRole("heading").first()).toBeVisible();

    await page.goto("/login", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: locale.login })).toBeVisible();

    await page.goto("/register", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: locale.register })).toBeVisible();

    await page.goto("/wishlist", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading").first()).toBeVisible();

    await page.goto("/checkout", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: locale.emptyCart })).toBeVisible();

    await page.goto("/admin", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(locale.accessDenied).first()).toBeVisible();
  });
}
