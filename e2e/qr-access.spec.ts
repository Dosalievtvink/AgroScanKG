import { expect, test } from "@playwright/test";

const address = "https://agroscankg.vercel.app/";

test("opens and copies the public QR in presentation mode and on mobile", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const launcher = page.getByRole("button", { name: "Открыть на смартфоне" });
  const dialog = page.getByRole("dialog", {
    name: "AgroScanKG на вашем смартфоне",
  });
  const code = dialog.getByRole("img", { name: "QR · agroscankg.vercel.app" });
  await expect(launcher).toHaveAttribute("title", "Открыть на смартфоне");
  await expect(launcher).toBeVisible();
  await launcher.click();
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "agroscankg.vercel.app" }),
  ).toHaveAttribute("href", address);
  await expect
    .poll(async () => (await code.boundingBox())?.width)
    .toBeGreaterThanOrEqual(420);
  expect((await code.boundingBox())?.width).toBeLessThanOrEqual(500);
  await code.screenshot({ path: test.info().outputPath("qr-desktop.png") });

  await dialog.getByRole("button", { name: "Скопировать ссылку" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Ссылка скопирована");
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(address);
  await dialog.getByRole("button", { name: "На весь экран" }).click();
  await expect(dialog).toHaveAttribute("data-expanded", "true");
  await expect
    .poll(async () => (await code.boundingBox())?.width)
    .toBeGreaterThan(500);
  await code.screenshot({ path: test.info().outputPath("qr-fullscreen.png") });
  await dialog.getByRole("button", { name: "Выйти из полного экрана" }).click();
  await expect(dialog).not.toHaveAttribute("data-expanded");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(launcher).toBeFocused();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem(
      "agroscan-settings-v1",
      JSON.stringify({ state: { theme: "dark", language: "ru" }, version: 0 }),
    );
    // Safari and embedded presentation modes can lack the native fullscreen API.
    Object.defineProperty(Element.prototype, "requestFullscreen", {
      value: undefined,
      configurable: true,
    });
  });
  await page.goto("/work/login");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await launcher.click();
  await expect(dialog).toBeVisible();
  await expect(code).toHaveCSS("background-color", "rgb(255, 255, 255)");
  const mobile = await code.boundingBox();
  expect(mobile).not.toBeNull();
  expect(mobile!.x).toBeGreaterThanOrEqual(0);
  expect(mobile!.x + mobile!.width).toBeLessThanOrEqual(390);
  await code.screenshot({ path: test.info().outputPath("qr-mobile-dark.png") });
  await dialog.getByRole("button", { name: "На весь экран" }).click();
  await expect(dialog).toHaveAttribute("data-expanded", "true");
  await expect.poll(async () => (await dialog.boundingBox())?.width).toBe(390);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toHaveAttribute("data-expanded");
  await dialog.getByRole("button", { name: "Закрыть" }).click();
  await expect(dialog).toBeHidden();
  await page.goto("/login");
  await page.getByRole("button", { name: "Войти в демо" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(launcher).toBeVisible();
});
