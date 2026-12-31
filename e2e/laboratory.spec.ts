import { expect, test } from "@playwright/test";

test("лабораторная очередь открывает пробу и сохраняет измерение", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(
    page.getByRole("button", { name: "Войти в демо" }),
  ).toBeEnabled();
  await page
    .getByRole("combobox", { name: "Роль", exact: true })
    .selectOption("laboratory-specialist");
  await page.getByRole("button", { name: "Войти в демо" }).click();
  await page
    .getByRole("navigation", { name: "Меню", exact: true })
    .getByRole("link", { name: "Рабочая очередь", exact: true })
    .click();

  await expect(
    page.getByRole("heading", { name: "Лаборатория", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Материал", exact: true })
    .selectOption("soil");
  await page
    .getByRole("region", { name: "В лаборатории", exact: true })
    .getByRole("link", { name: /LAB-/ })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Лабораторные измерения" }),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Добавить измерение", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Добавить измерение",
    exact: true,
  });
  await dialog.locator('[name="analyte"]').fill("Тестовый фосфор");
  await dialog.locator('[name="value"]').fill("12.5");
  await dialog.locator('[name="unit"]').fill("мг/кг");
  await dialog.locator('[name="method"]').fill("Демонстрационная методика");
  await dialog.getByRole("button", { name: "Сохранить измерение" }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  const row = page.getByRole("row", { name: /Тестовый фосфор/ });
  await expect(row).toContainText("мг/кг");
  await expect(row).toContainText("Демонстрационная методика");
  const profile = page.getByLabel("Профиль", { exact: true });
  await profile.click();
  await page
    .getByRole("combobox", { name: "Роль", exact: true })
    .selectOption("field-specialist");
  await expect(
    page.getByRole("heading", { name: "Лабораторные измерения" }),
  ).toHaveCount(0);
});
