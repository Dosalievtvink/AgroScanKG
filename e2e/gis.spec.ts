import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("GIS показывает связанные объекты и экспортирует выбранные слои", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Войти в демо" }).click();
  await page
    .getByRole("navigation", { name: "Меню", exact: true })
    .getByRole("link", { name: "GIS-карта", exact: true })
    .click();
  const list = page.getByRole("region", { name: "Объекты на карте" });
  const search = list.getByRole("searchbox", {
    name: "Поле, проба или координаты",
  });
  await search.fill("FLD-1-001");
  await expect(list.getByRole("button", { name: "FLD-1-010" })).toHaveCount(0);
  await list.getByRole("button", { name: "FLD-1-001", exact: true }).click();
  const selection = page.getByRole("region", { name: "Выбранный объект" });
  await expect(selection.getByText(/Площадь по контуру/)).toBeVisible();
  await expect(
    selection.getByRole("link", { name: "Открыть карточку" }),
  ).toHaveAttribute("href", "/fields/field-1");
  await search.fill("");

  await page.getByRole("checkbox", { name: "Образцы", exact: true }).uncheck();
  await expect(list.getByRole("button", { name: /LAB-/ })).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "GeoJSON", exact: true }).click();
  const exported = await download;
  expect(exported.suggestedFilename()).toBe("agroscan-gis.geojson");
  const path = await exported.path();
  expect(path).not.toBeNull();
  const { type, features } = JSON.parse(await readFile(path!, "utf8"));
  expect(type).toBe("FeatureCollection");
  expect(features).toHaveLength(9);
  expect(
    features.every(
      (feature: { properties: { kind: string } }) =>
        feature.properties.kind === "field",
    ),
  ).toBe(true);
  await selection.getByRole("button", { name: "Указать точку отбора" }).click();
  await page.locator("canvas.maplibregl-canvas").click();
  await selection.getByRole("link", { name: "Зарегистрировать пробу" }).click();
  const sample = page.getByRole("dialog", { name: "Новый образец" });
  await expect(sample.locator('[name="fieldId"]')).toHaveValue("field-1");
  await expect(sample.locator('[name="latitude"]')).not.toHaveValue("");
  await expect(sample.locator('[name="longitude"]')).not.toHaveValue("");
  await sample.locator('[name="code"]').fill("GIS-PIN-E2E");
  await sample.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(sample).toBeHidden();
  await page.goto("/laboratory/samples");
  await page
    .getByRole("searchbox", { name: "Поиск по реестру" })
    .fill("GIS-PIN-E2E");
  await expect(
    page.getByRole("link", { name: "GIS-PIN-E2E", exact: true }),
  ).toBeVisible();
});
