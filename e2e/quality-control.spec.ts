import { expect, test } from "@playwright/test";

test("лаборант фиксирует проверку, администратор утверждает и сохраняет историю", async ({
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
    .getByRole("link", { name: "Контроль качества", exact: true })
    .click();
  await page
    .getByRole("region", { name: "На проверке", exact: true })
    .getByRole("link", { name: /LAB-/ })
    .first()
    .click();

  await page
    .getByRole("button", { name: "Добавить измерение", exact: true })
    .click();
  const measure = page.getByRole("dialog", {
    name: "Добавить измерение",
    exact: true,
  });
  await measure.locator('[name="analyte"]').fill("Тестовый калий");
  await measure.locator('[name="value"]').fill("17.5");
  await measure.locator('[name="unit"]').fill("мг/кг");
  await measure.locator('[name="method"]').fill("Демонстрационная методика");
  await measure.getByRole("button", { name: "Сохранить измерение" }).click();
  await expect(measure).toBeHidden();

  await page
    .getByRole("button", { name: "Отметить проверку", exact: true })
    .click();
  const check = page.getByRole("dialog", {
    name: "Отметить проверку",
    exact: true,
  });
  await check.locator('[name="reviewer"]').fill("Демо лаборант");
  await check.getByRole("button", { name: "Подтвердить решение" }).click();
  await expect(check).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Утвердить результаты", exact: true }),
  ).toHaveCount(0);

  await page.getByLabel("Профиль", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Роль", exact: true })
    .selectOption("organization-admin");
  await page
    .getByRole("button", { name: "Утвердить результаты", exact: true })
    .click();
  const approval = page.getByRole("dialog", {
    name: "Утвердить результаты",
    exact: true,
  });
  await approval.locator('[name="reviewer"]').fill("Демо администратор");
  await approval.getByRole("button", { name: "Подтвердить решение" }).click();
  await expect(approval).toBeHidden();
  await page.reload();
  await expect(
    page.getByRole("region", { name: "Контроль качества", exact: true })
      .getByText("Демо администратор · Администратор", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Добавить измерение", exact: true }),
  ).toHaveCount(0);
});
