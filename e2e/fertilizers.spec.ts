import { expect, test } from "@playwright/test";

test("сравнивает два пользовательских сценария внесения удобрений", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Войти в демо" }).click();
  await page
    .getByRole("navigation", { name: "Меню", exact: true })
    .getByRole("link", { name: "Удобрения", exact: true })
    .click();

  const first = page.getByRole("region", { name: "Сценарий 1" });
  await first.getByRole("textbox", { name: "Площадь, га" }).fill("12,5");
  await first
    .getByRole("textbox", { name: "Заданная норма, кг/га" })
    .fill("100");
  await first.getByRole("textbox", { name: "Цена, сом/кг" }).fill("40");
  await first.getByRole("textbox", { name: "Внесение, сом/га" }).fill("900");
  await expect(first.getByText(/61\s250 сом/)).toBeVisible();
  await page.getByRole("button", { name: "Добавить сценарий" }).click();
  const second = page.getByRole("region", { name: "Сценарий 2" });
  await second.getByRole("textbox", { name: "Площадь, га" }).fill("12,5");
  await second
    .getByRole("textbox", { name: "Заданная норма, кг/га" })
    .fill("100");
  await second.getByRole("textbox", { name: "Цена, сом/кг" }).fill("30");
  await second.getByRole("textbox", { name: "Внесение, сом/га" }).fill("100");
  await expect(second.getByText(/38\s750 сом/)).toBeVisible();
  await expect(first.getByText(/61\s250 сом/)).toBeVisible();
});
