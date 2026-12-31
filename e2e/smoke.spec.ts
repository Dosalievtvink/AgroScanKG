import { expect, test, type Page } from "@playwright/test";

async function enterDemo(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Войти в демо" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Обзор" })).toBeVisible();
}

test("демонстрационный вход, сохранение темы и выход", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
  await enterDemo(page);

  await page.getByRole("button", { name: "Переключить тему" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Обзор" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.getByLabel("Профиль", { exact: true }).click();
  await page.getByRole("button", { name: "Выйти", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("поиск по клавиатуре учитывает выбранную организацию", async ({ page }) => {
  await enterDemo(page);

  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog", { name: "Поиск по платформе" });
  await expect(search).toBeVisible();
  const query = search.getByRole("textbox", { name: "Поиск по платформе" });
  await expect(query).toBeFocused();
  await query.fill("FLD-1-001");
  await expect(search.getByRole("link", { name: /Северное поле 1/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(search).toBeHidden();

  await page.locator('summary[aria-label="Организация"]').click();
  await page.getByRole("combobox", { name: "Организация" }).selectOption("org-osh");
  await expect(page.locator('summary[aria-label="Организация"]')).toContainText("AgroScan Ош");
  await page.keyboard.press("Control+k");
  await query.fill("FLD-1-001");
  await expect(search.getByText("По вашему запросу ничего не найдено")).toBeVisible();
  await query.fill("FLD-2-001");
  await search.getByRole("link", { name: /Северное поле 1/ }).click();
  await expect(page).toHaveURL(/\/fields\//);
  await expect(page.getByRole("heading", { name: "Северное поле 1" })).toBeVisible();
});

test("рабочая роль ограничивает меню, язык сохраняется", async ({ page }) => {
  await enterDemo(page);
  const navigation = page.getByRole("navigation", { name: "Меню", exact: true });
  await expect(navigation.getByRole("link", { name: "Заказы" })).toBeVisible();
  await page.getByLabel("Профиль", { exact: true }).click();
  await page.getByRole("combobox", { name: "Роль" }).selectOption("laboratory-specialist");
  await expect(navigation.getByRole("link", { name: "Заказы" })).toHaveCount(0);
  await expect(navigation.getByRole("link", { name: "Образцы" })).toBeVisible();

  await page.locator('summary[aria-label="Язык"]').click();
  await page.getByRole("combobox", { name: "Язык" }).selectOption("en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Menu", exact: true }).getByRole("link", { name: "Samples" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Orders", exact: true })).toHaveCount(0);
});

test("открытая рабочая область показывает потерю сети", async ({ page, context }) => {
  await enterDemo(page);
  await context.setOffline(true);
  await expect(page.getByText("Нет сети", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Обзор" })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("В сети", { exact: true })).toBeVisible();
});

test("обзор, поля, регистрация пробы и GIS помещаются на семи ширинах", async ({ page }) => {
  await enterDemo(page);
  const widths = [360, 390, 768, 1024, 1280, 1440, 1920];
  for (const path of ["/dashboard", "/fields", "/sampling/new", "/gis"]) {
    await page.goto(path);
    await expect(page.locator("main h1").first()).toBeVisible();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => {
        const root = document.documentElement;
        return root.scrollWidth - root.clientWidth;
      }), { message: `${path} at ${width}px` }).toBeLessThanOrEqual(1);
    }
  }
});

test.describe("мобильная рабочая область", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("открывает выдвижное меню и переходит к реестру полей", async ({ page }) => {
    await enterDemo(page);
    await page.getByRole("button", { name: "Меню", exact: true }).click();
    const drawer = page.getByRole("dialog", { name: "Меню", exact: true });
    await expect(drawer).toBeVisible();
    await drawer.getByRole("link", { name: "Поля", exact: true }).click();
    await expect(page).toHaveURL(/\/fields$/);
    await expect(drawer).toBeHidden();
    await expect(page.getByRole("heading", { name: "Поля", exact: true })).toBeVisible();
  });
});
