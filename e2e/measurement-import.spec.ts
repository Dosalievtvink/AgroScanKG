import { expect, test, type Page } from "@playwright/test";

const csvHeader = "sampleCode;analyte;value;unit;method;measuredAt";
const analyzed = "2026-12-07T03:00:00+06:00";
const validRow =
  "LAB-1-0004;Импортный калий;17,5;мг/кг;Демо методика;" + analyzed;

async function loadCsv(page: Page, filename: string, contents: string) {
  await page.locator('[name="results-file"]').setInputFiles({
    name: filename,
    mimeType: "text/csv",
    buffer: Buffer.from("\uFEFF" + contents),
  });
  await page
    .getByRole("button", { name: "Проверить файл", exact: true })
    .click();
}

test("проверяет импорт, сохраняет измерение и блокирует повторную загрузку", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Войти в демо" }).click();
  await page
    .getByRole("navigation", { name: "Меню", exact: true })
    .getByRole("link", { name: "Импорт результатов", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Импорт результатов", exact: true }),
  ).toBeVisible();

  await loadCsv(
    page,
    "invalid.csv",
    [csvHeader, validRow, validRow.replace("LAB-1-0004", "LAB-UNKNOWN")].join(
      "\r\n",
    ),
  );
  const start = page.getByRole("button", {
    name: "Импортировать результаты",
    exact: true,
  });
  await expect(page.getByText("Проверено строк 1 / 2", { exact: true })).toBeVisible();
  await expect(start).toBeDisabled();

  await loadCsv(page, "potassium.csv", [csvHeader, validRow].join("\r\n"));
  await expect(start).toBeEnabled();
  await start.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Подтвердить импорт", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Импорт завершён" })).toContainText("potassium.csv");
  await loadCsv(page, "duplicate.csv", [csvHeader, validRow].join("\r\n"));
  await expect(page.getByText("Проверено строк 0 / 1", { exact: true })).toBeVisible();
  await expect(start).toBeDisabled();

  await page
    .getByRole("navigation", { name: "Меню", exact: true })
    .getByRole("link", { name: "Образцы", exact: true })
    .click();
  await page
    .getByRole("searchbox", { name: "Поиск по реестру", exact: true })
    .fill("LAB-1-0004");
  await page.getByRole("link", { name: "LAB-1-0004", exact: true }).click();
  await expect(page).toHaveURL(/\/laboratory\/samples\/sample-4$/);
  await page.reload();
  const measurement = page.getByRole("row", { name: /Импортный калий/ });
  await expect(measurement).toHaveCount(1);
  await expect(measurement).toContainText(/17,5\sмг\/кг/);
});
