import { expect, test, type Page } from "@playwright/test";

async function openForm(page: Page, path: string, action: string) {
  await page.goto(path);
  await page.getByRole("button", { name: action, exact: true }).click();
  return page.getByRole("dialog", { name: action });
}

test("создаёт клиента, хозяйство, поле, заказ и GPS-пробу; сохраняет связи при перезагрузке", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Войти в демо" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  const customer = await openForm(page, "/customers", "Новый клиент");
  await customer.locator('[name="name"]').fill("Клиент сквозного теста");
  await customer.locator('[name="region"]').fill("Чуйская область");
  await customer
    .getByRole("button", { name: "Сохранить", exact: true })
    .click();
  await expect(customer).toBeHidden();

  const farm = await openForm(page, "/farms", "Новое хозяйство");
  await farm.locator('[name="name"]').fill("Хозяйство сквозного теста");
  await farm
    .locator('[name="customerId"]')
    .selectOption({ label: "Клиент сквозного теста" });
  await farm.locator('[name="region"]').fill("Чуйская область");
  await farm.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(farm).toBeHidden();

  const field = await openForm(page, "/fields", "Новое поле");
  await field.locator('[name="name"]').fill("Полевой участок теста");
  await field.locator('[name="code"]').fill("FLD-E2E-001");
  await field
    .locator('[name="farmId"]')
    .selectOption({ label: "Хозяйство сквозного теста" });
  await field.locator('[name="areaHa"]').fill("24.5");
  await field.locator('[name="crop"]').fill("Пшеница");
  await field.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(field).toBeHidden();

  const order = await openForm(page, "/orders", "Новый заказ");
  await order.locator('[name="code"]').fill("ORD-E2E-001");
  await order
    .locator('[name="customerId"]')
    .selectOption({ label: "Клиент сквозного теста" });
  await order
    .locator('[name="farmId"]')
    .selectOption({ label: "Хозяйство сквозного теста" });
  await order.getByRole("checkbox", { name: "Полевой участок теста" }).check();
  await order.locator('[name="sampleCount"]').fill("1");
  await order
    .getByRole("textbox", { name: "Услуга", exact: true })
    .fill("Анализ почвы");
  await order
    .getByRole("spinbutton", { name: "Цена, сом", exact: true })
    .fill("1200");
  await order.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(order).toBeHidden();

  await page.goto("/sampling/new");
  const sample = page.getByRole("dialog", { name: "Новый образец" });
  await sample.locator('[name="code"]').fill("SMP-E2E-001");
  await sample
    .locator('[name="farmId"]')
    .selectOption({ label: "Хозяйство сквозного теста" });
  await sample
    .locator('[name="fieldId"]')
    .selectOption({ label: "Полевой участок теста" });
  await sample
    .locator('[name="orderId"]')
    .selectOption({ label: "ORD-E2E-001" });
  await sample.locator('[name="latitude"]').fill("42.81");
  await sample.locator('[name="longitude"]').fill("74.51");
  await sample.locator('[name="depthCm"]').fill("20");
  await sample.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(sample).toBeHidden();

  await page.goto("/laboratory/samples");
  await page.reload();
  await page
    .getByRole("searchbox", { name: "Поиск по реестру" })
    .fill("SMP-E2E-001");
  await page.getByRole("link", { name: "SMP-E2E-001", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "SMP-E2E-001" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Полевой участок теста" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "ORD-E2E-001" })).toBeVisible();
});
