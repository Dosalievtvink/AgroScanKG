import { expect, test } from "@playwright/test";

test("guest, presentation and guided tour use the public demo", async ({
  page,
}) => {
  await page.goto("/guest");
  await expect(
    page.getByRole("heading", { name: "Гостевой режим" }),
  ).toBeVisible();
  const video = page.getByRole("link", {
    name: "Посмотреть демонстрационный ролик",
  });
  const asset = new URL((await video.getAttribute("href"))!, page.url());
  const response = await page.request.get(asset.toString(), {
    headers: { Range: "bytes=0-63" },
  });
  expect(response.ok()).toBeTruthy();
  expect(response.headers()["content-type"]).toContain("video/mp4");
  await page
    .getByRole("button", { name: "Открыть GIS-карту", exact: true })
    .click();
  await expect(page).toHaveURL(/\/gis\?field=field-1$/);
  await expect(
    page.getByRole("heading", { name: "GIS-карта", exact: true }),
  ).toBeVisible();
  const showcase = page.getByRole("complementary", {
    name: "AgroScanKG Showcase",
  });
  const menu = showcase.getByText("AgroScanKG Showcase", { exact: true });
  await menu.click();
  await showcase.getByRole("button", { name: "Режим презентации" }).click();
  const shortcuts = showcase.getByRole("navigation", {
    name: "Режим презентации",
  });
  await expect(shortcuts).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute(
    "data-showcase-presentation",
  );
  await shortcuts.getByRole("link", { name: "Отчёты" }).click();
  await expect(page).toHaveURL(/\/reports$/);
  await page
    .getByText("DEMO · Чуйская долина · поле FLD-1-001", { exact: true })
    .click();
  const example = page.getByRole("link", { name: "Открыть DEMO-отчёт (PDF)" });
  await expect(example).toBeVisible();
  const pdf = await page.request.get(
    new URL((await example.getAttribute("href"))!, page.url()).toString(),
  );
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
  await showcase.getByRole("button", { name: "Открыть на смартфоне" }).click();
  await expect(
    page.getByRole("dialog", { name: "AgroScanKG на вашем смартфоне" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Закрыть", exact: true }).click();
  await shortcuts.getByRole("button", { name: "Выйти" }).click();
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-showcase-presentation",
  );

  await menu.click();
  await showcase.getByRole("button", { name: "Как это работает" }).click();
  const tour = showcase.getByRole("region", { name: "Как это работает" });
  await expect(page).toHaveURL(/\/sampling$/);
  await tour.getByRole("button", { name: "Далее" }).click();
  await expect(page).toHaveURL(/\/laboratory$/);
  await tour.getByRole("button", { name: "Назад" }).click();
  await expect(page).toHaveURL(/\/sampling$/);
  for (const path of [
    /\/laboratory$/,
    /\/gis\?field=field-1$/,
    /\/fields\/field-1$/,
    /#field-recommendations$/,
    /\/reports$/,
  ]) {
    await tour.getByRole("button", { name: "Далее" }).click();
    await expect(page).toHaveURL(path);
  }
  await tour.getByRole("button", { name: "Готово" }).click();
  await expect(tour).toBeHidden();
});
