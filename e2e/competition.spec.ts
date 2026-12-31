import { expect, test } from "@playwright/test";

test("показывает путь от обзора Чуйской долины до PDF и роли фермера", async ({
  page,
}) => {
  test.setTimeout(95_000);
  await page.goto("/login");
  await page.getByRole("button", { name: "Войти в демо" }).click();
  const showcase = page.getByRole("region", { name: "Демонстрация для жюри" });
  const metrics = page.getByRole("region", { name: "Ключевые показатели" });
  await expect(metrics.getByText("50", { exact: true })).toBeVisible();
  await showcase
    .getByRole("button", { name: "Подготовить DEMO для жюри" })
    .click();
  await expect(metrics.getByText("51", { exact: true })).toBeVisible();
  await expect(metrics.getByText(/утверждено 1/)).toBeVisible();
  await page.reload();
  await expect(metrics.getByText("51", { exact: true })).toBeVisible();
  await showcase.getByRole("link", { name: "Открыть поле FLD-1-001" }).click();
  await expect(page).toHaveURL(/\/fields\/field-1$/);
  await page.getByRole("link", { name: "Открыть поле на GIS-карте" }).click();
  await expect(page).toHaveURL(/\/gis\?field=field-1$/);
  await expect(
    page.getByRole("region", { name: "Выбранный объект" }),
  ).toContainText("Площадь по контуру");
  const analyte = page.getByRole("combobox", {
    name: "Показатель",
    exact: true,
  });
  const rows = page.getByRole("row");
  for (const [name, value] of [
    ["Азот (N)", "27 мг/кг"],
    ["Фосфор (P)", "20 мг/кг"],
    ["Калий (K)", "135 мг/кг"],
    ["pH", "6,8 pH"],
  ]) {
    await analyte.selectOption(name);
    const row = rows.filter({ hasText: "DEMO-CHUY-NPK" });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(name);
    await expect(row).toContainText(value);
  }
  await rows
    .filter({ hasText: "DEMO-CHUY-NPK" })
    .getByRole("button", { name: "DEMO-CHUY-NPK", exact: true })
    .click();
  const selection = page.getByRole("region", { name: "Выбранный объект" });
  await expect(selection).toContainText("6,8 pH");
  await selection.getByRole("link", { name: "Открыть карточку" }).click();
  await expect(
    page.getByRole("heading", { name: "DEMO-CHUY-NPK" }),
  ).toBeVisible();
  await page.locator('a[href="/fields/field-1"]').first().click();
  await page.getByLabel("Профиль", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Роль", exact: true })
    .selectOption("agronomist");

  const advice = page.getByRole("region", { name: "Рекомендации агронома" });
  await advice
    .getByLabel("Заключение агронома")
    .fill(
      "Синтетический пример показывает обработку NPK и pH. Состояние поля по этим данным не оценивается.",
    );
  await advice
    .getByLabel("Выявленные проблемы")
    .fill("Для производственного решения нужны фактические измерения.");
  const action =
    "Повторить отбор на участке и передать пробы на лабораторный анализ.";
  await advice.getByLabel("Рекомендации", { exact: true }).fill(action);
  await advice.getByRole("button", { name: "Сохранить черновик" }).click();
  await expect(advice.getByRole("status")).toHaveText("Черновик сохранён");
  await advice.getByRole("button", { name: "Утвердить рекомендации" }).click();
  await expect(advice.getByText(/Утверждено/).first()).toBeVisible();
  await page
    .getByRole("navigation", { name: "Меню", exact: true })
    .getByRole("link", { name: "Отчёты", exact: true })
    .click();
  await page.getByRole("button", { name: "Новый отчёт", exact: true }).click();
  const builder = page.getByRole("dialog", { name: "Новый отчёт" });
  await builder.locator('[name="fieldId"]').selectOption("field-1");
  const title = "Чуйская долина · обследование поля FLD-1-001";
  await builder.locator('[name="title"]').fill(title);
  await builder.getByRole("button", { name: "Сформировать отчёт" }).click();
  await expect(page).toHaveURL(/\/reports\/[^/]+$/);
  const report = new URL(page.url()).pathname;
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const map = page.getByRole("img", {
    name: "Расположение границы и точек отбора на поле",
  });
  await expect(map.locator("path")).toHaveCount(1);
  await expect(map.locator("circle")).toHaveCount(1);
  await expect(page.getByText(action, { exact: true })).toBeVisible();
  await page.emulateMedia({ media: "print" });
  const pdf = await page.pdf({
    path: test.info().outputPath("AgroScanKG-DEMO-Chuy.pdf"),
    preferCSSPageSize: true,
    printBackground: true,
  });
  expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  await page.emulateMedia({ media: "screen" });

  await page.getByLabel("Профиль", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Роль", exact: true })
    .selectOption("farmer");
  await page.goto("/fields/field-1");
  await expect(advice.getByText(action, { exact: true })).toBeVisible();
  await expect(
    advice.getByRole("button", { name: "Утвердить рекомендации" }),
  ).toHaveCount(0);
  await advice
    .getByRole("link", { name: new RegExp("обследование поля FLD-1-001") })
    .click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByText(action, { exact: true })).toBeVisible();

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [path, heading] of [
      ["/dashboard", "Обзор"],
      ["/fields/field-1", "Северное поле 1"],
      ["/gis?field=field-1", "GIS-карта"],
      ["/laboratory/samples/sample-demo-competition", "DEMO-CHUY-NPK"],
      [report, title],
    ]) {
      await page.goto(path);
      await expect(
        page.getByRole("heading", { name: heading, exact: true }),
      ).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width + 1);
    }
  }
});
