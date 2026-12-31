import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { readSheet } from "read-excel-file/node";

test("строит отчёт и GIS-слой только по утверждённому снимку измерений", async ({
  page,
}) => {
  test.setTimeout(100_000);
  await page.goto("/login");
  await expect(
    page.getByRole("button", { name: "Войти в демо" }),
  ).toBeEnabled();
  await page
    .getByRole("combobox", { name: "Роль", exact: true })
    .selectOption("laboratory-specialist");
  await page.getByRole("button", { name: "Войти в демо" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto("/laboratory/samples/sample-7");
  await page
    .getByRole("button", { name: "Добавить измерение", exact: true })
    .click();
  const entry = page.getByRole("dialog", {
    name: "Добавить измерение",
    exact: true,
  });
  await entry.locator('[name="analyte"]').fill("Тестовый показатель GIS");
  await entry.locator('[name="value"]').fill("12.5");
  await entry.locator('[name="unit"]').fill("мг/кг");
  await entry.locator('[name="method"]').fill("Тестовая методика GIS");
  await entry
    .getByRole("button", { name: "Сохранить измерение", exact: true })
    .click();
  await expect(entry).toBeHidden();

  await page
    .getByRole("button", { name: "Отметить проверку", exact: true })
    .click();
  const check = page.getByRole("dialog", {
    name: "Отметить проверку",
    exact: true,
  });
  await check.locator('[name="reviewer"]').fill("Демо лаборант");
  await check
    .getByRole("button", { name: "Подтвердить решение", exact: true })
    .click();
  await expect(check).toBeHidden();

  await page.getByLabel("Профиль", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Роль", exact: true })
    .selectOption("agronomist");
  await expect(
    page.getByRole("combobox", { name: "Роль", exact: true }),
  ).toBeHidden();
  await page
    .getByRole("button", { name: "Утвердить результаты", exact: true })
    .click();
  const approve = page.getByRole("dialog", {
    name: "Утвердить результаты",
    exact: true,
  });
  await approve.locator('[name="reviewer"]').fill("Демо агроном");
  await approve
    .getByRole("button", { name: "Подтвердить решение", exact: true })
    .click();
  await expect(approve).toBeHidden();

  const nav = page.getByRole("navigation", { name: "Меню", exact: true });
  await page.goto("/fields/field-7");
  const advice = page.getByRole("region", { name: "Рекомендации агронома" });
  await advice
    .getByLabel("Заключение агронома")
    .fill("Проверены результаты участка");
  await advice
    .getByLabel("Выявленные проблемы")
    .fill("Нужен контроль повторной пробы");
  await advice
    .getByLabel("Рекомендации", { exact: true })
    .fill("Повторить отбор в контрольной точке");
  await advice.getByLabel("Приоритет").selectOption("high");
  await advice.getByRole("button", { name: "Сохранить черновик" }).click();
  await expect(advice.getByRole("status")).toHaveText("Черновик сохранён");
  await page.reload();
  await expect(advice.getByLabel("Заключение агронома")).toHaveValue(
    "Проверены результаты участка",
  );
  await advice.getByRole("button", { name: "Утвердить рекомендации" }).click();
  await expect(advice.getByText(/Утверждено.*Высокий/)).toBeVisible();
  await nav.getByRole("link", { name: "Отчёты", exact: true }).click();
  await page.getByRole("button", { name: "Новый отчёт", exact: true }).click();
  const create = page.getByRole("dialog", { name: "Новый отчёт", exact: true });
  await create.locator('[name="fieldId"]').selectOption("field-7");
  await create.locator('[name="title"]').fill("Демо отчёт по полю 7");
  await create
    .getByRole("button", { name: "Сформировать отчёт", exact: true })
    .click();
  await expect(page).toHaveURL(/\/reports\/[^/]+$/);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Демо отчёт по полю 7", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Тестовый показатель GIS", { exact: true }),
  ).toBeVisible();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Скачать CSV", exact: true }).click();
  const csvFile = await pending;
  expect(csvFile.suggestedFilename()).toMatch(/\.csv$/);
  const csv = await readFile((await csvFile.path())!, "utf8");
  expect(csv).toContain("DEMO");
  expect(csv).toContain("Тестовая методика GIS");
  expect(csv).toContain("12.5");
  expect(csv).toContain("Повторить отбор в контрольной точке");
  await expect(
    page.getByRole("heading", { name: "Рекомендации агронома" }),
  ).toBeVisible();

  const excelDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Скачать XLSX", exact: true }).click();
  const excelFile = await excelDownload;
  expect(excelFile.suggestedFilename()).toMatch(/\.xlsx$/);
  const xlsxRows = await readSheet((await excelFile.path())!);
  expect(xlsxRows.flat()).toContain("Тестовый показатель GIS");
  expect(xlsxRows.flat()).toContain(12.5);

  await page.emulateMedia({ media: "print" });
  await expect(nav).toBeHidden();
  const pdf = await page.pdf({ preferCSSPageSize: true });
  expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  await page.emulateMedia({ media: "screen" });

  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog", { name: "Поиск по платформе" });
  await search.getByRole("textbox").fill("Демо отчёт по полю 7");
  await expect(
    search.getByRole("link", { name: /Демо отчёт по полю 7/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(search).toBeHidden();
  await page.goto("/laboratory/samples/sample-7");
  await expect(
    page.getByText("Отчёт сформирован", { exact: true }).first(),
  ).toBeVisible();
  await page.getByLabel("Профиль", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Роль", exact: true })
    .selectOption("organization-admin");
  await page.locator('a[href^="/orders/"]').first().click();
  await expect(
    page
      .getByRole("region", { name: "Отчёты" })
      .getByRole("link", { name: /Демо отчёт по полю 7/ }),
  ).toBeVisible();

  await nav.getByRole("link", { name: "GIS-карта", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "Утверждённые измерения", exact: true })
    .check();
  await expect(
    page.getByRole("row", { name: /Тестовый показатель GIS/ }),
  ).toContainText("Тестовая методика GIS");
});
