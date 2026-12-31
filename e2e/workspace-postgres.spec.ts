import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { readSheet } from "read-excel-file/node";
import writeXlsxFile from "write-excel-file/node";

const importHeader = [
  "sampleCode",
  "analyte",
  "value",
  "unit",
  "method",
  "measuredAt",
];

async function previewImport(page: Page, name: string, buffer: Buffer) {
  await page.locator('[name="results-file"]').setInputFiles({
    name,
    buffer,
    mimeType: name.endsWith(".csv")
      ? "text/csv"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  await page
    .getByRole("button", { name: "Проверить файл", exact: true })
    .click();
}

async function confirmImport(page: Page) {
  await page
    .getByRole("button", { name: "Импортировать результаты", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Подтвердить импорт", exact: true })
    .click();
}

test("activates an invite, persists real records and isolates organizations", async ({
  page,
}) => {
  test.skip(
    process.env.AGROSCAN_E2E_WORK !== "1" || !process.env.DATABASE_URL,
    "Requires an explicitly configured PostgreSQL deployment.",
  );
  test.setTimeout(240_000);
  page.setDefaultTimeout(15_000);

  const owner = randomUUID();
  const foreign = randomUUID();
  const email = owner + "@example.invalid";
  const reviewerEmail = "review-" + email;
  const reviewerPassword = randomBytes(24).toString("base64url");
  const password = randomBytes(24).toString("base64url");
  const token = randomBytes(32).toString("hex");
  const digest = createHash("sha256").update(token).digest("hex");
  const organization = "AgroScanKG QA " + owner.slice(0, 8);
  const bishkekInput = (minutesAgo: number) =>
    new Date(Date.now() + (360 - minutesAgo) * 60_000)
      .toISOString()
      .slice(0, 16);
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 10_000,
  });

  try {
    await pool.query(
      "INSERT INTO agroscan.organizations (id,name) VALUES ($1,$2),($3,$4)",
      [owner, organization, foreign, "QA isolated"],
    );
    await pool.query(
      "INSERT INTO agroscan.work_invites (token_hash,organization_id,email,expires_at) VALUES ($1,$2,$3,now()+interval '1 hour')",
      [digest, owner, email],
    );
    await page.goto("/work/" + owner);
    await expect(page).toHaveURL(/\/work\/login$/);
    await page.goto("/work/activate#" + token);
    await page
      .getByRole("textbox", { name: "Имя", exact: true })
      .fill("Проверка рабочего входа");
    await page.getByRole("textbox", { name: "Электронная почта" }).fill(email);
    await page.locator('[name="password"]').fill(password);
    await page.getByRole("button", { name: "Активировать доступ" }).click();
    await expect(page).toHaveURL(/\/work\/login\?activated=1$/);

    await page.getByRole("textbox", { name: "Электронная почта" }).fill(email);
    await page.locator('[name="password"]').fill(password);
    await page.getByRole("button", { name: "Войти", exact: true }).click();
    await expect(
      page.getByRole("link", { name: organization, exact: true }),
    ).toBeVisible();
    await page.getByRole("link", { name: organization, exact: true }).click();
    await expect(
      page.getByRole("heading", { name: organization, exact: true }),
    ).toBeVisible();

    const client = page.getByRole("form", { name: "Добавить клиента" });
    await client.getByLabel("Название").fill("Проверочный клиент");
    await client.getByRole("button", { name: "Добавить клиента" }).click();
    await expect(client.getByRole("status")).toHaveText("Запись сохранена.");

    const farm = page.getByRole("form", { name: "Добавить хозяйство" });
    await farm.getByLabel("Название").fill("Проверочное хозяйство");
    await farm
      .getByLabel("Клиент")
      .selectOption({ label: "Проверочный клиент" });
    await farm.getByRole("button", { name: "Добавить хозяйство" }).click();
    await expect(farm.getByRole("status")).toHaveText("Запись сохранена.");

    const field = page.getByRole("form", { name: "Добавить поле" });
    await field.getByLabel("Название").fill("Проверочное поле");
    await field
      .getByLabel("Хозяйство")
      .selectOption({ label: "Проверочное хозяйство" });
    await field.getByLabel("Код поля").fill("QA-001");
    await field.getByLabel("Площадь").fill("12,5");
    await field.getByRole("button", { name: "Добавить поле" }).click();
    await expect(field.getByRole("status")).toHaveText("Запись сохранена.");
    await page.reload();
    await expect(
      page.getByText("Проверочное поле", { exact: true }),
    ).toBeVisible();
    expect(
      (
        await pool.query(
          "SELECT code,area_ha::text AS area FROM agroscan.fields WHERE organization_id=$1",
          [owner],
        )
      ).rows,
    ).toEqual([{ code: "QA-001", area: "12.5" }]);

    await page
      .getByRole("link", { name: "Проверочное поле", exact: true })
      .click();
    await expect(page).toHaveURL(/\/fields\/[a-f0-9-]+$/);
    const fieldPath = new URL(page.url()).pathname;
    const draw = page.getByRole("form", { name: "Сохранить контур" });
    await draw
      .getByLabel("Координаты GeoJSON")
      .fill('{"type":"Point","coordinates":[74.5,42.8]}');
    await draw
      .getByRole("button", { name: "Сохранить контур", exact: true })
      .click();
    await expect(draw.getByRole("alert")).toContainText(
      "Polygon или MultiPolygon",
    );
    const boundary = (east: number) =>
      JSON.stringify({
        type: "Polygon",
        coordinates: [
          [
            [74.49, 42.79],
            [east, 42.79],
            [east, 42.81],
            [74.49, 42.81],
            [74.49, 42.79],
          ],
        ],
      });
    await draw.getByLabel("Загрузить GeoJSON").setInputFiles({
      name: "qa.geojson",
      mimeType: "application/geo+json",
      buffer: Buffer.from(boundary(74.51)),
    });
    await expect(draw.getByLabel("Координаты GeoJSON")).toHaveValue(
      boundary(74.51),
    );
    await draw
      .getByRole("button", { name: "Сохранить контур", exact: true })
      .click();
    await expect(draw.getByRole("status")).toHaveText("Граница сохранена.");
    await expect(page.getByText(/Площадь по контуру/)).toBeVisible();

    const staleTab = await page.context().newPage();
    try {
      await staleTab.goto(fieldPath);
      await expect(staleTab.getByText(/Версия 1/)).toBeVisible();
      await draw.getByLabel("Координаты GeoJSON").fill(boundary(74.52));
      await draw
        .getByRole("button", { name: "Сохранить контур", exact: true })
        .click();
      await expect(page.getByText(/Версия 2/)).toBeVisible();
      const staleForm = staleTab.getByRole("form", {
        name: "Сохранить контур",
      });
      await staleForm.getByLabel("Координаты GeoJSON").fill(boundary(74.53));
      await staleForm
        .getByRole("button", { name: "Сохранить контур", exact: true })
        .click();
      await expect(staleForm.getByRole("alert")).toContainText(
        "Контур уже изменён",
      );
    } finally {
      await staleTab.close();
    }
    await page.getByRole("link", { name: "GIS-карта" }).click();
    await expect(page.getByRole("link", { name: "QA-001" })).toBeVisible();
    const geoPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Скачать GeoJSON" }).click();
    const geo = await geoPromise;
    const exported = JSON.parse(await readFile((await geo.path())!, "utf8"));
    expect(exported.features).toMatchObject([
      {
        geometry: {
          type: "MultiPolygon",
          coordinates: [
            [
              [
                [74.49, 42.79],
                [74.52, 42.79],
                [74.52, 42.81],
                [74.49, 42.81],
                [74.49, 42.79],
              ],
            ],
          ],
        },
        properties: { kind: "field", code: "QA-001" },
      },
    ]);
    await page
      .getByRole("button", { name: "Показать QA-001 на карте" })
      .click();
    await page
      .getByRole("link", { name: "Рисовать контур", exact: true })
      .click();
    await expect(page).toHaveURL(/\?draw=1$/);
    const sketch = page.getByRole("region", { name: "Рисование контура" });
    const sketchCanvas = sketch.locator("canvas.maplibregl-canvas");
    await sketchCanvas.click({ position: { x: 155, y: 130 } });
    await sketchCanvas.click({ position: { x: 295, y: 150 } });
    await sketchCanvas.click({ position: { x: 240, y: 220 } });
    await expect(
      sketch.getByRole("status").filter({ hasText: "Вершин 3" }),
    ).toBeVisible();
    await sketch.getByRole("button", { name: "Использовать контур" }).click();
    await expect(draw.getByLabel("Координаты GeoJSON")).toHaveValue(
      /"Polygon"/,
    );
    await draw
      .getByRole("button", { name: "Сохранить контур", exact: true })
      .click();
    await expect(page.getByText(/Версия 3/)).toBeVisible();
    await page.getByRole("link", { name: "Рабочие реестры" }).click();

    await page.getByRole("link", { name: "Лаборатория", exact: true }).click();
    const methodsPath = `/work/${owner}/laboratory/methods`;
    await page
      .getByRole("link", { name: "Показатели и методики", exact: true })
      .click();
    const methodForm = page.getByRole("form", { name: "Добавить методику" });
    const catalog = page.getByRole("region", { name: "Справочник методик" });
    for (const definition of [
      {
        material: "soil",
        analyte: "pH",
        unit: "pH",
        method: "Методика проверки",
        document: "QA-SOIL-01",
      },
      {
        material: "water",
        analyte: "pH",
        unit: "pH",
        method: "Методика для воды",
        document: "QA-WATER-01",
      },
      {
        material: "soil",
        analyte: "Калий из CSV",
        unit: "мг/кг",
        method: "Методика импорта",
        document: "QA-CSV-01",
      },
    ]) {
      await methodForm
        .getByLabel("Материал пробы")
        .selectOption(definition.material);
      await methodForm.getByLabel("Показатель").fill(definition.analyte);
      await methodForm.getByLabel("Единица измерения").fill(definition.unit);
      await methodForm.getByLabel("Название методики").fill(definition.method);
      await methodForm
        .getByLabel("Номер или версия документа")
        .fill(definition.document);
      await methodForm.getByRole("button").click();
      await expect(
        catalog.getByText(definition.document, { exact: true }),
      ).toBeVisible();
    }
    const filters = page.getByRole("form", { name: "Фильтры справочника" });
    await filters.getByLabel("Материал").selectOption("water");
    await filters.getByRole("button", { name: "Найти" }).click();
    await expect(page).toHaveURL(/material=water/);
    await expect(
      catalog.getByText("QA-WATER-01", { exact: true }),
    ).toBeVisible();
    await expect(catalog.getByText("QA-SOIL-01", { exact: true })).toHaveCount(
      0,
    );
    await page
      .getByRole("link", { name: "Рабочая лаборатория", exact: true })
      .click();
    await page
      .getByRole("link", { name: "Контроль качества", exact: true })
      .click();
    const instrument = page.getByRole("form", { name: "Добавить прибор" });
    await instrument.getByLabel("Код прибора").fill("QA-PH");
    await instrument.getByLabel("Название прибора").fill("Проверочный прибор");
    await instrument.getByLabel("Серийный номер").fill("SYNTHETIC-QA");
    await instrument.getByRole("button").click();
    await expect(instrument.getByRole("status")).toHaveText(
      "Запись сохранена.",
    );
    for (const kind of ["Калибровка", "Обслуживание"]) {
      const event = page.getByRole("form", { name: kind, exact: true });
      await event
        .getByLabel("Прибор")
        .selectOption({ label: "QA-PH · Проверочный прибор" });
      await event.getByLabel("Дата и время операции").fill(bishkekInput(90));
      if (kind === "Калибровка")
        await event.getByLabel("Результат").selectOption("pass");
      await event
        .getByLabel("Что выполнено")
        .fill(`Проверочная запись: ${kind}`);
      await event.getByRole("button").click();
      await expect(event.getByRole("status")).toHaveText("Запись сохранена.");
      await expect(
        page.getByText(`Проверочная запись: ${kind}`, { exact: true }),
      ).toBeVisible();
    }
    await page
      .getByRole("link", { name: "Рабочая лаборатория", exact: true })
      .click();
    const sample = page.getByRole("form", { name: "Зарегистрировать пробу" });
    await sample
      .getByRole("combobox", { name: "Поле", exact: true })
      .selectOption({ label: "Проверочное поле · QA-001" });
    await sample.getByLabel("Код пробы").fill("QA-CONTROL-001");
    await sample.getByLabel("Дата и время отбора").fill(bishkekInput(65));
    await sample.getByText("Контрольная проба", { exact: true }).click();
    await sample.getByLabel("Тип контроля").selectOption("reference");
    await sample
      .getByLabel("Описание контроля")
      .fill("Подготовленный контрольный раствор");
    await sample.getByRole("button").click();
    await expect(sample.getByRole("status")).toHaveText("Запись сохранена.");
    await page
      .getByRole("link", { name: "Контроль качества", exact: true })
      .click();
    await expect(
      page.getByRole("listitem").filter({ hasText: "QA-CONTROL-001" }),
    ).toContainText("Стандартный образец");
    await page
      .getByRole("link", { name: "Рабочая лаборатория", exact: true })
      .click();
    await sample
      .getByRole("combobox", { name: "Поле", exact: true })
      .selectOption({ label: "Проверочное поле · QA-001" });
    await sample.getByLabel("Код пробы").fill("QA-SMP-001");
    await sample.getByLabel("Дата и время отбора").fill(bishkekInput(60));
    await sample.getByLabel("Широта").fill("42,8");
    await sample.getByLabel("Долгота").fill("74,5");
    await sample
      .getByRole("button", { name: "Зарегистрировать пробу" })
      .click();
    await sample.getByRole("status").waitFor();
    await page.getByRole("link", { name: "Вода", exact: true }).click();
    await expect(page).toHaveURL(/material=water/);
    await expect(page.getByRole("link", { name: "QA-SMP-001" })).toHaveCount(0);
    await page.getByRole("link", { name: "Почва", exact: true }).click();
    await expect(page).toHaveURL(/material=soil/);
    await page.getByRole("link", { name: "QA-SMP-001" }).click();
    await expect(
      page.getByRole("heading", { name: "QA-SMP-001" }),
    ).toBeVisible();
    await expect(
      page.getByRole("form", { name: "Добавить измерение" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("form", { name: "Сформировать отчёт" }),
    ).toHaveCount(0);
    await page
      .getByRole("button", { name: "Принять пробу", exact: true })
      .click();
    const measure = page.getByRole("form", { name: "Добавить измерение" });
    await measure.getByLabel("Показатель").fill("pH");
    await measure.getByLabel("Значение").fill("6,7");
    await measure.getByLabel("Единица").fill("мг/кг");
    await measure
      .getByRole("textbox", { name: "Методика", exact: true })
      .fill("Методика проверки");
    await measure.getByLabel("Дата и время измерения").fill(bishkekInput(30));
    await measure.getByRole("button", { name: "Добавить измерение" }).click();
    await expect(measure.getByRole("alert")).toContainText(
      "укажите единицу pH",
    );
    const methodPicker = measure.getByLabel("Запись справочника");
    await expect(
      methodPicker.getByRole("option", { name: /Методика для воды/ }),
    ).toHaveCount(0);
    await methodPicker.selectOption({ label: "pH · pH · Методика проверки" });
    await measure.getByLabel("Значение").fill("6,7");
    await measure
      .getByLabel("Прибор")
      .selectOption({ label: "QA-PH · Проверочный прибор" });
    await measure.getByLabel("Дата и время измерения").fill(bishkekInput(30));
    await measure.getByRole("button", { name: "Добавить измерение" }).click();
    await expect(measure.getByRole("status")).toHaveText("Запись сохранена.");
    await page.reload();
    await expect(page.getByText("pH · 6,7 pH", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Документ методики · QA-SOIL-01", { exact: true }),
    ).toBeVisible();
    const samplePath = new URL(page.url()).pathname;
    await page.goto(methodsPath);
    const soilProfile = catalog
      .getByRole("listitem")
      .filter({ hasText: "QA-SOIL-01" });
    await soilProfile
      .getByText("Архивировать методику", { exact: true })
      .click();
    await soilProfile
      .getByRole("button", { name: "Подтвердить архивирование" })
      .click();
    await expect(soilProfile).toHaveCount(0);
    await page.goto(samplePath);
    await expect(
      methodPicker.getByRole("option", { name: "pH · pH · Методика проверки" }),
    ).toHaveCount(0);
    await expect(
      page.getByText("Документ методики · QA-SOIL-01", { exact: true }),
    ).toBeVisible();
    const persisted = await pool.query(
      "SELECT m.value::text,m.recorded_by IS NOT NULL AS recorded,s.status FROM agroscan.measurements m JOIN agroscan.samples s ON s.id=m.sample_id AND s.organization_id=m.organization_id WHERE m.organization_id=$1",
      [owner],
    );
    expect(persisted.rows).toEqual([
      { value: "6.7", recorded: true, status: "received" },
    ]);
    await measure.getByLabel("Показатель").fill("pH");
    await measure.getByLabel("Значение").fill("6,9");
    await measure.getByLabel("Единица").fill("pH");
    await measure
      .getByRole("textbox", { name: "Методика", exact: true })
      .fill("Методика проверки");
    await measure
      .getByLabel("Прибор")
      .selectOption({ label: "QA-PH · Проверочный прибор" });
    await measure.getByLabel("Дата и время измерения").fill(bishkekInput(25));
    await measure.getByRole("button").click();
    await expect(page.getByText(/размах 0,2 pH/)).toBeVisible();

    const importPath = `/work/${owner}/laboratory/import`;
    await page.goto(importPath);
    const csvRow = [
      "QA-SMP-001",
      "Калий из CSV",
      "17,5",
      "мг/кг",
      "Методика импорта",
      bishkekInput(19),
    ];
    const csvBuffer = (...rows: string[][]) =>
      Buffer.from(
        [importHeader, ...rows].map((row) => row.join(";")).join("\r\n"),
      );
    const importButton = page.getByRole("button", {
      name: "Импортировать результаты",
      exact: true,
    });
    await previewImport(
      page,
      "blocked.csv",
      csvBuffer(csvRow, ["QA-CONTROL-001", ...csvRow.slice(1)]),
    );
    await expect(
      page.getByText("Проверено строк 1 / 2", { exact: true }),
    ).toBeVisible();
    await expect(importButton).toBeDisabled();

    await page
      .getByLabel("Прибор для всей загрузки")
      .selectOption({ label: "QA-PH · Проверочный прибор" });
    await previewImport(page, "measurements.csv", csvBuffer(csvRow));
    await expect(importButton).toBeEnabled();
    await confirmImport(page);
    await expect(
      page.getByRole("status").filter({ hasText: "Импорт завершён" }),
    ).toContainText("measurements.csv");
    await previewImport(page, "repeat.csv", csvBuffer(csvRow));
    await expect(
      page.getByText("Проверено строк 0 / 1", { exact: true }),
    ).toBeVisible();
    await expect(importButton).toBeDisabled();

    const xlsxRow = [
      "QA-SMP-001",
      "Фосфор из XLSX",
      "21.3",
      "мг/кг",
      "Методика импорта",
      bishkekInput(18),
    ];
    const workbook = await writeXlsxFile(
      [importHeader, xlsxRow].map((row) =>
        row.map((value) => ({ type: String, value })),
      ),
    ).toBuffer();
    await previewImport(page, "measurements.xlsx", workbook);
    await expect(importButton).toBeEnabled();
    await confirmImport(page);
    await expect(
      page.getByRole("status").filter({ hasText: "Импорт завершён" }),
    ).toContainText("measurements.xlsx");
    await page.reload();
    const importHistory = page.getByRole("region", { name: "Журнал импорта" });
    await expect(
      importHistory.getByText("measurements.csv", { exact: true }),
    ).toBeVisible();
    await expect(
      importHistory.getByText("measurements.xlsx", { exact: true }),
    ).toBeVisible();
    await page.goto(samplePath);
    await expect(
      page.getByText("Импорт · measurements.csv · строка 2", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Импорт · measurements.xlsx · строка 2", { exact: true }),
    ).toBeVisible();

    const staleImporter = await page.context().newPage();
    try {
      await staleImporter.goto(importPath);
      await previewImport(
        staleImporter,
        "stale.csv",
        csvBuffer([
          csvRow[0],
          "После передачи на проверку",
          ...csvRow.slice(2),
        ]),
      );
      await expect(
        staleImporter.getByText("Проверено строк 1 / 1", { exact: true }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Передать на проверку", exact: true })
        .click();
      await expect(
        page.getByRole("button", { name: "Утвердить результаты", exact: true }),
      ).toBeVisible();
      await confirmImport(staleImporter);
      await expect(
        staleImporter
          .getByRole("alert")
          .filter({ hasText: "Импорт доступен только для принятых проб" }),
      ).toBeVisible();
    } finally {
      await staleImporter.close();
    }
    const importJobs = await pool.query(
      "SELECT file_name,inserted FROM agroscan.lab_measurement_imports WHERE organization_id=$1 ORDER BY file_name",
      [owner],
    );
    expect(importJobs.rows).toEqual([
      { file_name: "measurements.csv", inserted: 1 },
      { file_name: "measurements.xlsx", inserted: 1 },
    ]);
    const approval = page.getByRole("form", { name: "Утвердить результаты" });
    await approval.getByRole("button").click();
    await expect(approval.getByRole("alert")).toContainText(
      "не вносил измерения",
    );
    await expect(
      page.getByRole("form", { name: "Добавить измерение" }),
    ).toHaveCount(0);

    await page.goto("/work/" + owner);
    const invitation = page.getByRole("form", {
      name: "Пригласить сотрудника",
    });
    await invitation.getByLabel("Почта сотрудника").fill(reviewerEmail);
    await invitation
      .getByRole("combobox", { name: "Роль сотрудника" })
      .selectOption("agronomist");
    await invitation
      .getByRole("button", { name: "Создать приглашение" })
      .click();
    const invitePath = await invitation
      .getByRole("link", { name: "Ссылка для активации" })
      .getAttribute("href");
    expect(invitePath).toBeTruthy();
    await page.getByRole("button", { name: "Выйти", exact: true }).click();
    await expect(page).toHaveURL(/\/work\/login$/);
    await page.goto(invitePath!);
    await page
      .getByRole("textbox", { name: "Имя", exact: true })
      .fill("Проверяющий агроном");
    await page
      .getByRole("textbox", { name: "Электронная почта" })
      .fill(reviewerEmail);
    await page.locator('[name="password"]').fill(reviewerPassword);
    await page.getByRole("button", { name: "Активировать доступ" }).click();
    await expect(page).toHaveURL(/\/work\/login\?activated=1$/);
    await page
      .getByRole("textbox", { name: "Электронная почта" })
      .fill(reviewerEmail);
    await page.locator('[name="password"]').fill(reviewerPassword);
    await page.getByRole("button", { name: "Войти", exact: true }).click();
    await expect(page).toHaveURL(/\/work$/);
    await page.goto(importPath);
    await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
    await page.goto(samplePath);
    await approval.getByRole("button").click();
    await expect(approval.getByRole("alert")).toContainText(
      "Сначала отметьте проверку",
    );
    const deviation = page.getByRole("form", { name: "Записать отклонение" });
    await deviation
      .getByLabel("Нарушение методики")
      .fill("Проверить журнал температуры");
    await deviation.getByRole("button").click();
    await expect(deviation.getByRole("status")).toBeVisible();
    const check = page.getByRole("form", { name: "Отметить проверку" });
    await check.getByRole("button").click();
    await expect(check.getByRole("alert")).toContainText("открытое отклонение");
    await page.getByText("Закрыть отклонение", { exact: true }).first().click();
    const resolution = page.getByRole("form", { name: "Закрыть отклонение" });
    await resolution
      .getByLabel("Как устранено")
      .fill("Журнал температуры сверён");
    await resolution.getByRole("button").click();
    await expect(page.getByText(/Журнал температуры сверён/)).toBeVisible();
    await check.getByRole("button").click();
    const history = page.getByRole("list", {
      name: "История контроля качества",
    });
    await expect(history.getByText("Проверена", { exact: true })).toBeVisible();
    await approval.getByRole("button").click();
    await expect(
      history.getByText(/Проверяющий агроном/).first(),
    ).toBeVisible();
    await expect(
      history.getByText("Измерений в утверждённой версии: 4"),
    ).toBeVisible();
    const result = await pool.query(
      "SELECT measurement_snapshot FROM agroscan.quality_decisions WHERE organization_id=$1 AND decision='approve'",
      [owner],
    );
    expect(result.rows[0].measurement_snapshot).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          analyte: "pH",
          value: "6.7",
          replicate_number: 1,
          instrument_code: "QA-PH",
          method_reference: "QA-SOIL-01",
        }),
        expect.objectContaining({
          analyte: "pH",
          value: "6.9",
          replicate_number: 2,
          instrument_code: "QA-PH",
        }),
        expect.objectContaining({
          analyte: "Калий из CSV",
          import_file: "measurements.csv",
          import_row: 2,
          instrument_code: "QA-PH",
          method_reference: "QA-CSV-01",
        }),
        expect.objectContaining({
          analyte: "Фосфор из XLSX",
          import_file: "measurements.xlsx",
          import_row: 2,
        }),
      ]),
    );

    const reportForm = page.getByRole("form", { name: "Сформировать отчёт" });
    const liveTile = page.waitForResponse(
      (response) =>
        response.url().startsWith("https://tiles.openfreemap.org/planet/") &&
        response.url().endsWith(".pbf") &&
        response.ok(),
    );
    await page.goto(`/work/${owner}/gis`);
    await liveTile;
    const map = page.getByRole("region", { name: "Поля и пробы", exact: true });
    await expect(map).toHaveAttribute("data-basemap", "streets");
    await page.getByLabel("Подложка").selectOption("local");
    await expect(map).toHaveAttribute("data-basemap", "local");
    await page.getByLabel("Подложка").selectOption("streets");
    await expect(map).toHaveAttribute("data-basemap", "streets");
    const finder = page.getByRole("searchbox", {
      name: "Найти поле, пробу или координаты",
    });
    await finder.fill("42.80, 74.50");
    await finder.press("Enter");
    await finder.fill("");
    const measureButton = page.getByRole("button", {
      name: "Расстояние",
      exact: true,
    });
    await measureButton.click();
    const canvas = page.locator("canvas.maplibregl-canvas");
    await canvas.click({ position: { x: 105, y: 170 } });
    await canvas.click({ position: { x: 220, y: 200 } });
    await expect(
      page.getByRole("status").filter({ hasText: /\d+\s*(м|км)/ }),
    ).toBeVisible();
    await measureButton.click();
    const mapObject = page
      .getByRole("listitem")
      .filter({ hasText: "QA-SMP-001" });
    await expect(mapObject).toContainText("Утверждённая проба");
    await expect(canvas).toBeVisible();
    await page
      .getByRole("checkbox", { name: "Утверждённые измерения" })
      .check();
    const readings = page.getByRole("region", { name: "Таблица измерений" });
    await expect(
      readings.getByRole("row", { name: /Калий из CSV/ }),
    ).toBeVisible();
    if (process.env.AGROSCAN_CAPTURE_MAP === "1") {
      await page
        .getByRole("button", { name: "Все объекты", exact: true })
        .click();
      await page.screenshot({
        path: test.info().outputPath("work-gis.png"),
        fullPage: true,
      });
    }
    await page
      .getByRole("region", { name: "Фильтры утверждённых измерений" })
      .getByRole("combobox", { name: "Показатель", exact: true })
      .selectOption("pH");
    await expect(
      readings.getByRole("row", { name: /Калий из CSV/ }),
    ).toHaveCount(0);
    const valuesPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Скачать измерения CSV" }).click();
    const valuesFile = await valuesPromise;
    expect(await readFile((await valuesFile.path())!, "utf8")).toContain(
      "Методика проверки",
    );
    await mapObject.getByRole("link", { name: "QA-SMP-001" }).click();
    async function issueReport(conclusion: string) {
      await reportForm.getByLabel("Заключение специалиста").fill(conclusion);
      await reportForm
        .getByRole("button", { name: "Сформировать отчёт" })
        .click();
      await expect(page).toHaveURL(/\/reports\/[^/]+$/);
      return new URL(page.url()).pathname;
    }

    const firstReport = await issueReport("Проверочное заключение");
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Анализ почвы" }),
    ).toBeVisible();
    await expect(
      page.getByText("Проверочный клиент", { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("row", { name: /6,7/ })).toContainText("QA-PH");
    const csvPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Скачать CSV" }).click();
    const csv = await csvPromise;
    expect(csv.suggestedFilename()).toBe("LAB-QA-SMP-001-v1.csv");
    const contents = await readFile((await csv.path())!, "utf8");
    expect(contents).toContain("Методика проверки");
    expect(contents).toContain("QA-SOIL-01");
    const xlsxPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Скачать XLSX" }).click();
    const xlsx = await xlsxPromise;
    expect(xlsx.suggestedFilename()).toBe("LAB-QA-SMP-001-v1.xlsx");
    expect((await readSheet((await xlsx.path())!)).flat()).toContain(6.7);
    await page.emulateMedia({ media: "print" });
    await expect(
      page.getByRole("button", { name: "Скачать CSV" }),
    ).toBeHidden();
    const pdf = await page.pdf({ preferCSSPageSize: true });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    await page.emulateMedia({ media: "screen" });

    await page.getByRole("link", { name: "К пробе" }).click();
    expect(await issueReport("Проверочное заключение")).toBe(firstReport);
    await page.getByRole("link", { name: "К пробе" }).click();
    const secondReport = await issueReport("Уточнённое заключение");
    expect(secondReport).not.toBe(firstReport);
    await page.getByRole("link", { name: "К отчётам" }).click();
    const archive = page.getByRole("region", { name: "История отчётов" });
    await expect(
      archive.getByRole("listitem").filter({ hasText: "LAB-QA-SMP-001-v2" }),
    ).toContainText("Актуальная версия");
    await expect(
      archive.getByRole("listitem").filter({ hasText: "LAB-QA-SMP-001-v1" }),
    ).toContainText("Архивная версия");
    await archive.getByRole("link", { name: "LAB-QA-SMP-001-v1" }).click();
    await expect(
      page.getByText("Проверочное заключение", { exact: true }),
    ).toBeVisible();

    await page.getByRole("link", { name: "К пробе" }).click();
    const reopen = page.getByRole("form", { name: "Открыть исправление" });
    await reopen.getByLabel("Причина").fill("Проверка истории отчётов");
    await reopen.getByRole("button").click();
    await expect(reportForm).toHaveCount(0);
    await page.goto(`/work/${owner}/gis`);
    await page
      .getByRole("checkbox", { name: "Утверждённые измерения" })
      .check();
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: "Нет утверждённых измерений с координатами" }),
    ).toBeVisible();
    await page.goto(secondReport);
    await expect(
      page.getByText("Архивная версия", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Уточнённое заключение", { exact: true }),
    ).toBeVisible();
    expect(
      (
        await pool.query(
          "SELECT version, conclusion FROM agroscan.laboratory_reports WHERE organization_id=$1 ORDER BY version",
          [owner],
        )
      ).rows,
    ).toEqual([
      { version: 1, conclusion: "Проверочное заключение" },
      { version: 2, conclusion: "Уточнённое заключение" },
    ]);
    await page.goto(secondReport.replace(owner, foreign));
    await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
    await page.goto(fieldPath.replace(owner, foreign));
    await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
    await page.goto(`${methodsPath}?status=archived`);
    await expect(soilProfile).toBeVisible();
    await soilProfile
      .getByRole("button", { name: "Восстановить методику" })
      .click();
    await expect(soilProfile).toHaveCount(0);
    await page.goto(methodsPath);
    await expect(soilProfile).toBeVisible();

    await page.goto("/work/" + foreign);
    await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
    await expect(page.getByText("QA isolated", { exact: true })).toHaveCount(0);
    await page.goto("/work");
    await page.getByRole("button", { name: "Выйти" }).click();
    await expect(page).toHaveURL(/\/work\/login$/);
    await page.goto("/work/" + owner);
    await expect(page).toHaveURL(/\/work\/login$/);
  } finally {
    try {
      for (const table of [
        "laboratory_reports",
        "quality_decisions",
        "lab_method_deviations",
        "measurements",
        "lab_method_profiles",
        "lab_measurement_imports",
        "lab_instrument_events",
        "lab_instruments",
        "samples",
        "field_boundary_versions",
        "fields",
        "farms",
        "customers",
        "work_invites",
        "memberships",
      ]) {
        await pool.query(
          "DELETE FROM agroscan." + table + " WHERE organization_id=$1",
          [owner],
        );
      }
      await pool.query(
        'DELETE FROM agroscan_auth."user" WHERE email IN ($1,$2)',
        [email, reviewerEmail],
      );
      await pool.query(
        "DELETE FROM agroscan.organizations WHERE id IN ($1,$2)",
        [owner, foreign],
      );
    } finally {
      await pool.end();
    }
  }
});
