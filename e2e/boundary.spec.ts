import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("imports a field boundary and exports the saved geometry from GIS", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Войти в демо" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/fields/field-1");
  const editor = page.getByRole("region", { name: "Граница поля" });
  await editor.getByRole("button", { name: "Редактировать границу" }).click();
  await editor
    .getByRole("textbox", { name: "Координаты GeoJSON" })
    .fill('{"type":"Point","coordinates":[74,42]}');
  await editor.getByRole("button", { name: "Сохранить границу" }).click();
  await expect(editor.getByRole("alert")).toBeVisible();
  const geometry = {
    type: "Polygon",
    coordinates: [
      [
        [74.5, 42.8],
        [74.51, 42.8],
        [74.5, 42.81],
        [74.5, 42.8],
      ],
    ],
  };
  await editor.getByLabel("Загрузить GeoJSON").setInputFiles({
    name: "field.geojson",
    mimeType: "application/geo+json",
    buffer: Buffer.from(JSON.stringify(geometry)),
  });
  await expect(
    editor.getByRole("textbox", { name: "Координаты GeoJSON" }),
  ).toHaveValue(JSON.stringify(geometry));
  await editor.getByRole("button", { name: "Сохранить границу" }).click();
  await expect(editor.getByRole("status")).toHaveText("Граница сохранена");
  await page.reload();
  await editor.getByRole("link", { name: "GIS-карта" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "GeoJSON", exact: true }).click();
  const file = await download;
  const exportData = JSON.parse(await readFile((await file.path())!, "utf8"));
  expect(
    exportData.features.find(
      (entry: { properties: { id: string } }) =>
        entry.properties.id === "field-1",
    ).geometry,
  ).toEqual(geometry);
});
