import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import Papa from "papaparse";
import { Pool } from "pg";
import { encodeFertilitySeries } from "../src/domain/fertility-analytics";

const metric = {
  material: "soil",
  analyte: "pH",
  unit: "pH",
  method: "Проверочная методика",
  reference: "QA-01",
} as const;
const secondMetric = { ...metric, analyte: "Фосфор", unit: "мг/кг" } as const;

type TestReading = {
  id: string;
  analyte: string;
  unit: string;
  method: string;
  method_reference: string;
  value: string;
  qualifier: string;
};

function reading(
  value: number,
  qualifier = "equals",
  reference: string = metric.reference,
): TestReading {
  return {
    id: randomUUID(),
    analyte: metric.analyte,
    unit: metric.unit,
    method: metric.method,
    method_reference: reference,
    value: String(value),
    qualifier,
  };
}

async function seedFields(
  db: Pool,
  organization: string,
  rows: { code: string; name: string; farm: string }[],
) {
  const customer = randomUUID();
  await db.query(
    "INSERT INTO agroscan.customers (organization_id,id,name) VALUES ($1,$2,$3)",
    [organization, customer, "Синтетический клиент"],
  );
  const farms = new Map<string, string>();
  const fields = new Map<string, string>();
  for (const row of rows) {
    let farm = farms.get(row.farm);
    if (!farm) {
      farm = randomUUID();
      await db.query(
        "INSERT INTO agroscan.farms (organization_id,id,customer_id,name) VALUES ($1,$2,$3,$4)",
        [organization, farm, customer, row.farm],
      );
      farms.set(row.farm, farm);
    }
    const field = randomUUID();
    await db.query(
      "INSERT INTO agroscan.fields (organization_id,id,farm_id,code,name) VALUES ($1,$2,$3,$4,$5)",
      [organization, field, farm, row.code, row.name],
    );
    fields.set(row.code, field);
  }
  return fields;
}

async function seedApproval(
  db: Pool,
  data: {
    organization: string;
    field: string;
    code: string;
    collection: string;
    readings: ReturnType<typeof reading>[];
    material?: "soil" | "water";
    control?: boolean;
    reopened?: boolean;
  },
) {
  const {
    organization,
    field,
    code,
    collection,
    readings,
    control,
    reopened,
    material = "soil",
  } = data;
  const sample = randomUUID();
  await db.query(
    `INSERT INTO agroscan.samples (organization_id,id,field_id,code,material,collected_at,status,received_at,received_by,submitted_by,control_kind,control_reference,location)
     VALUES ($1,$2,$3,$4,$9,$5,$6,$5,'qa-operator','qa-operator',$7,$8,ST_SetSRID(ST_MakePoint(74.61,42.87),4326))`,
    [
      organization,
      sample,
      field,
      code,
      collection,
      reopened ? "received" : "approved",
      control ? "reference" : null,
      control ? "Синтетический контроль" : null,
      material,
    ],
  );
  await db.query(
    `INSERT INTO agroscan.quality_decisions (organization_id,id,sample_id,decision,actor_id,actor_name,measurement_snapshot,created_at)
     VALUES ($1,$2,$3,'approve','qa-reviewer','Проверяющий', $4::jsonb,$5)`,
    [
      organization,
      randomUUID(),
      sample,
      JSON.stringify(
        readings.map((item) => ({
          ...item,
          measured_at: collection,
          notes: null,
        })),
      ),
      collection,
    ],
  );
  if (reopened) {
    await db.query(
      `INSERT INTO agroscan.quality_decisions (organization_id,id,sample_id,decision,actor_id,actor_name,reason,created_at)
       VALUES ($1,$2,$3,'reopen','qa-reviewer','Проверяющий','Повторное открытие',$4::timestamptz+interval '1 hour')`,
      [organization, randomUUID(), sample, collection],
    );
  }
  return sample;
}

test("compares approved samples and preserves source snapshots in field reports", async ({
  page,
}) => {
  test.skip(
    process.env.AGROSCAN_E2E_WORK !== "1" || !process.env.DATABASE_URL,
    "Requires an explicitly configured PostgreSQL deployment.",
  );
  test.setTimeout(140_000);
  const organization = randomUUID();
  const foreign = randomUUID();
  const email = `${organization}@example.invalid`;
  const password = randomBytes(24).toString("base64url");
  const invite = randomBytes(32).toString("hex");
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 10_000,
  });
  try {
    await pool.query(
      "INSERT INTO agroscan.organizations (id,name) VALUES ($1,$2),($3,$4)",
      [
        organization,
        `QA плодородие ${organization.slice(0, 8)}`,
        foreign,
        "QA другая организация",
      ],
    );
    await pool.query(
      "INSERT INTO agroscan.work_invites (token_hash,organization_id,email,expires_at) VALUES ($1,$2,$3,now()+interval '1 hour')",
      [createHash("sha256").update(invite).digest("hex"), organization, email],
    );
    const fields = await seedFields(pool, organization, [
      { code: "QA-E", name: "Восточное поле", farm: "Восточное хозяйство" },
      { code: "QA-W", name: "Западное поле", farm: "Западное хозяйство" },
      { code: "QA-L", name: "Проба ниже предела", farm: "Западное хозяйство" },
      { code: "QA-N", name: "Поле без проб", farm: "Восточное хозяйство" },
    ]);
    const foreignFields = await seedFields(pool, foreign, [
      { code: "QA-E", name: "Чужое поле", farm: "Чужое хозяйство" },
    ]);
    const newYear = "2025-12-31T21:00:00.000Z";
    await seedApproval(pool, {
      organization,
      field: fields.get("QA-E")!,
      code: "E1",
      collection: newYear,
      readings: [
        reading(5),
        reading(5),
        reading(8),
        reading(12, "equals", "QA-02"),
        { ...reading(1), unit: "другая единица" },
        {
          ...reading(32),
          analyte: secondMetric.analyte,
          unit: secondMetric.unit,
        },
      ],
    });
    await seedApproval(pool, {
      organization,
      field: fields.get("QA-W")!,
      code: "W1",
      collection: "2025-10-10T05:00:00.000Z",
      readings: [reading(8)],
    });
    await seedApproval(pool, {
      organization,
      field: fields.get("QA-L")!,
      code: "L1",
      collection: "2025-11-30T21:00:00.000Z",
      readings: [reading(7, "less-than")],
    });
    await seedApproval(pool, {
      organization,
      field: fields.get("QA-E")!,
      code: "CONTROL",
      collection: newYear,
      readings: [reading(11)],
      control: true,
    });
    await seedApproval(pool, {
      organization,
      field: fields.get("QA-E")!,
      code: "REOPEN",
      collection: newYear,
      readings: [reading(13)],
      reopened: true,
    });
    await seedApproval(pool, {
      organization: foreign,
      field: foreignFields.get("QA-E")!,
      code: "FOREIGN",
      collection: newYear,
      readings: [reading(14)],
    });

    await page.goto(`/work/activate#${invite}`);
    await page
      .getByRole("textbox", { name: "Имя", exact: true })
      .fill("Аналитик проверки");
    await page.getByRole("textbox", { name: "Электронная почта" }).fill(email);
    await page.locator('[name="password"]').fill(password);
    await page.getByRole("button", { name: "Активировать доступ" }).click();
    await expect(page).toHaveURL(/\/work\/login\?activated=1$/);
    await page.getByRole("textbox", { name: "Электронная почта" }).fill(email);
    await page.locator('[name="password"]').fill(password);
    await page.getByRole("button", { name: "Войти", exact: true }).click();
    await expect(page).toHaveURL(/\/work$/);

    const analytics = `/work/${organization}/analytics`;
    const selection = new URLSearchParams({
      series: encodeFertilitySeries(metric),
    });
    await page.goto(`${analytics}?${selection}`);
    await expect(
      page.getByRole("heading", { name: "Аналитика плодородия" }),
    ).toBeVisible();
    const table = page
      .getByRole("region", { name: "Таблица сравнения" })
      .getByRole("table");
    await expect(
      table.getByRole("row", { name: /Восточное поле/ }).locator("td"),
    ).toHaveText(["1 / 1", /0\s*%/, "3", "0", "6", "6", "6", "6"]);
    await expect(
      table.getByRole("row", { name: /Проба ниже предела/ }).locator("td"),
    ).toHaveText(["0 / 1", /100\s*%/, "0", "1", "—", "—", "—", "—"]);
    await expect(table.getByRole("row", { name: /Чужое поле/ })).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: /Средние по группам/ }),
    ).toBeVisible();
    const trend = page.getByRole("img", { name: /Динамика по сезонам/ });
    await expect(trend.locator("circle")).toHaveCount(2);
    await expect(trend.locator("line")).toHaveCount(1);
    await expect(
      page
        .getByRole("img", { name: /Значения отдельных проб/ })
        .locator("circle"),
    ).toHaveCount(2);
    const seasonTable = page.getByRole("table", { name: "Средние по сезонам" });
    await expect(
      seasonTable.getByRole("row", { name: /^2026/ }).locator("td"),
    ).toHaveText(["6", "—", "—", "—"]);
    await expect(
      seasonTable.getByRole("row", { name: /^2025/ }).locator("td"),
    ).toHaveText(["—", "—", "—", "8"]);
    if (process.env.AGROSCAN_CAPTURE_ANALYTICS === "1") {
      await page.screenshot({
        path: test.info().outputPath("fertility.png"),
        fullPage: true,
      });
    }
    const bins = page
      .getByRole("figure")
      .filter({
        has: page.getByRole("heading", { name: /Распределение проб/ }),
      })
      .getByRole("listitem");
    await expect(bins).toHaveCount(8);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await bins.evaluateAll(
        (items) =>
          new Set(items.map((item) => item.getBoundingClientRect().top)).size,
      ),
    ).toBe(1);
    await page.setViewportSize({ width: 1280, height: 720 });

    const filters = page.getByRole("form", { name: "Параметры сравнения" });
    await filters
      .getByRole("combobox", { name: "Сравнить по" })
      .selectOption("year");
    await filters.getByRole("button", { name: "Сравнить" }).click();
    await expect(page).toHaveURL(/group=year/);
    await expect(
      table.getByRole("row", { name: /^2026/ }).locator("td"),
    ).toHaveText(["1 / 1", /0\s*%/, "3", "0", "6", "6", "6", "6"]);
    await expect(
      table.getByRole("row", { name: /^2025/ }).locator("td"),
    ).toHaveText(["1 / 2", /50\s*%/, "1", "1", "8", "8", "8", "8"]);
    await filters
      .getByRole("combobox", { name: "Сравнить по" })
      .selectOption("season");
    await filters.getByRole("button", { name: "Сравнить" }).click();
    await expect(page).toHaveURL(/group=season/);
    await expect(
      table.getByRole("row", { name: /^2026 · Зима/ }).locator("td"),
    ).toHaveText(["1 / 2", /50\s*%/, "3", "1", "6", "6", "6", "6"]);
    await expect(
      table.getByRole("row", { name: /^2025 · Осень/ }).locator("td"),
    ).toHaveText(["1 / 1", /0\s*%/, "1", "0", "8", "8", "8", "8"]);
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Скачать CSV" }).click();
    const file = await download;
    const csv = Papa.parse<Record<string, string>>(
      await readFile((await file.path())!, "utf8"),
      { header: true, skipEmptyLines: true },
    );
    expect(csv.errors).toEqual([]);
    expect(csv.data.map((row) => row.Группа)).toEqual([
      "Все выбранные пробы",
      "2025 · Осень",
      "2026 · Зима",
    ]);
    expect(csv.data[0]).toMatchObject({
      Группа: "Все выбранные пробы",
      "Документ методики": "QA-01",
      "Утверждённых проб": "3",
      "Числовых измерений": "4",
      "Измерения с < или >": "1",
      Среднее: "7",
      Медиана: "7",
    });

    await filters
      .getByRole("combobox", { name: "Второй набор измерений" })
      .selectOption(encodeFertilitySeries(secondMetric));
    await filters.getByRole("button", { name: "Сравнить" }).click();
    const paired = page.getByRole("region", {
      name: "Сравнение наборов измерений",
    });
    await expect(
      paired.getByRole("heading", { name: "pH · pH" }),
    ).toBeVisible();
    await expect(
      paired.getByRole("heading", { name: "Фосфор · мг/кг" }),
    ).toBeVisible();
    await expect(paired.getByText("32", { exact: true })).toHaveCount(2);
    const exportHref = await page
      .getByRole("link", { name: "Скачать CSV" })
      .getAttribute("href");
    const exportBoth = await page.request.get(exportHref!);
    expect(exportBoth.status()).toBe(200);
    const pairedCsv = Papa.parse<Record<string, string>>(
      await exportBoth.text(),
      { header: true, skipEmptyLines: true },
    );
    expect(pairedCsv.errors).toEqual([]);
    expect(
      pairedCsv.data.filter((row) => row.Группа === "Все выбранные пробы"),
    ).toMatchObject([
      { Показатель: "pH", Единица: "pH", Среднее: "7" },
      { Показатель: "Фосфор", Единица: "мг/кг", Среднее: "32" },
    ]);

    const singleDay = new URLSearchParams({
      series: encodeFertilitySeries(metric),
      group: "farm",
      from: "2026-01-01",
      to: "2026-01-01",
    });
    await page.goto(`${analytics}?${singleDay}`);
    await expect(
      table.getByRole("row", { name: /Восточное хозяйство/ }),
    ).toBeVisible();
    await expect(
      table.getByRole("row", { name: /Западное хозяйство/ }),
    ).toHaveCount(0);
    const deny = await page.request.get(
      `/work/${foreign}/analytics/export?${selection}`,
    );
    expect(deny.status()).toBe(404);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(391);

    await test.step("Версии отчётов по полю на утверждённых пробах", async () => {
      const field = fields.get("QA-E")!;
      await pool.query(
        "UPDATE agroscan.fields SET boundary=ST_Multi(ST_MakeEnvelope(74.608,42.868,74.613,42.873,4326)) WHERE organization_id=$1 AND id=$2",
        [organization, field],
      );
      const waterId = await seedApproval(pool, {
        organization,
        field,
        code: "E2",
        collection: newYear,
        readings: [reading(7.2)],
        material: "water",
      });
      const index = `/work/${organization}/reports/fields`;
      const builder = `${index}?field=${field}`;
      const form = page.getByRole("form", { name: "Сформировать отчёт" });
      const submit = form.getByRole("button", { name: "Сформировать отчёт" });
      async function chooseSamples() {
        await page.goto(builder);
        await expect(form.getByRole("checkbox")).toHaveCount(2);
        await form.getByRole("checkbox", { name: /E1/ }).check();
        await expect(submit).toBeDisabled();
        await form.getByRole("checkbox", { name: /E2/ }).check();
      }
      async function issue(conclusion: string) {
        await chooseSamples();
        await form.getByLabel("Комментарий специалиста").fill(conclusion);
        await submit.click();
        await expect(page).toHaveURL(/\/reports\/fields\/[0-9a-f-]+$/);
        return page.url();
      }
      const first = await issue("Сводное заключение");
      const map = page.getByRole("img", {
        name: "Расположение границы и точек отбора на поле",
      });
      await expect(map.locator("path")).toHaveCount(1);
      await expect(map.locator("circle")).toHaveCount(1);
      await expect(
        page.getByRole("heading", { name: "Сводный отчёт по полю" }),
      ).toBeVisible();
      await expect(
        page
          .getByRole("table", { name: "Измерения E1" })
          .getByRole("row", { name: /pH/ }),
      ).toHaveCount(5);
      await expect(
        page
          .getByRole("table", { name: "Измерения E2" })
          .getByRole("row", { name: /pH/ }),
      ).toHaveCount(1);
      expect(await issue("Сводное заключение")).toBe(first);
      const second = await issue("Уточнённое сводное заключение");
      expect(second).not.toBe(first);

      const exportCsv = page.waitForEvent("download");
      await page.getByRole("button", { name: "Скачать CSV" }).click();
      const exportPath = await (await exportCsv).path();
      const sourceRows = Papa.parse<Record<string, string>>(
        await readFile(exportPath!, "utf8"),
        { header: true, skipEmptyLines: true },
      );
      expect(sourceRows.errors).toEqual([]);
      expect(sourceRows.data).toHaveLength(7);
      expect(
        sourceRows.data.find((row) => row["Код образца"] === "E2"),
      ).toMatchObject({
        "Тип образца": "Вода",
        Значение: "7.2",
        "Документ методики": "QA-01",
      });
      const exportXlsx = page.waitForEvent("download");
      await page.getByRole("button", { name: "Скачать XLSX" }).click();
      expect((await exportXlsx).suggestedFilename()).toBe("FIELD-QA-E-v2.xlsx");
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(391);
      await page.emulateMedia({ media: "print" });
      await expect(
        page.getByRole("button", { name: "Печать / PDF" }),
      ).toBeHidden();
      await expect(map).toBeVisible();
      await page.emulateMedia({ media: "screen" });

      await chooseSamples();
      await pool.query(
        "UPDATE agroscan.samples SET status='received' WHERE organization_id=$1 AND id=$2",
        [organization, waterId],
      );
      await submit.click();
      await expect(form.getByRole("alert")).toHaveText(
        /утверждение проб изменились/,
      );
      await page.goto(second);
      await expect(
        page.getByText("Архивная версия", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("table", { name: "Измерения E2" }),
      ).toBeVisible();
      await page.getByRole("link", { name: "К отчётам по полям" }).click();
      const fieldHistory = page.getByRole("region", {
        name: "История отчётов по полям",
      });
      await expect(fieldHistory.getByRole("link")).toHaveCount(2);
      const unauthorized = await page.request.get(
        second.replace(organization, foreign),
      );
      expect(unauthorized.status()).toBe(404);
    });
    await test.step("Паспорт поля без проб и его архив", async () => {
      const field = fields.get("QA-N")!;
      const builder = `/work/${organization}/reports/fields?field=${field}&kind=passport`;
      const passport = page.getByRole("button", {
        name: "Сформировать паспорт",
      });
      async function issuePassport() {
        await page.goto(builder);
        await passport.click();
        await expect(page).toHaveURL(/\/reports\/fields\/[0-9a-f-]+$/);
        return page.url();
      }
      await pool.query(
        "UPDATE agroscan.fields SET area_ha=5.5 WHERE organization_id=$1 AND id=$2",
        [organization, field],
      );
      const first = await issuePassport();
      await expect(
        page.getByRole("heading", { name: "Паспорт поля" }),
      ).toBeVisible();
      await expect(page.getByText(/PASS-QA-N-v1/)).toBeVisible();
      await expect(page.getByText("5,5 га", { exact: true })).toBeVisible();
      await expect(page.getByRole("img", { name: "Граница поля" })).toHaveCount(
        0,
      );
      expect(await issuePassport()).toBe(first);
      await pool.query(
        `UPDATE agroscan.fields SET area_ha=6.2,boundary_version=1,
        boundary=ST_Multi(ST_MakeEnvelope(74.608,42.868,74.610,42.870,4326)) WHERE organization_id=$1 AND id=$2`,
        [organization, field],
      );
      const next = await issuePassport();
      expect(next).not.toBe(first);
      await expect(
        page.getByRole("img", { name: "Граница поля" }),
      ).toBeVisible();
      await expect(page.getByText("6,2 га", { exact: true })).toBeVisible();
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: "Скачать CSV" }).click();
      const localFile = await (await download).path();
      const csv = Papa.parse<Record<string, string>>(
        await readFile(localFile!, "utf8"),
        { header: true, skipEmptyLines: true },
      );
      expect(csv.data).toHaveLength(1);
      expect(csv.data[0]).toMatchObject({
        "Номер отчёта": "PASS-QA-N-v2",
        "Площадь в реестре, га": "6.2",
        "Версия контура": "1",
      });
      expect(Number(csv.data[0]["Площадь по контуру, га"])).toBeGreaterThan(0);
      await page.goto(first);
      await expect(
        page.getByText("Архивная версия", { exact: true }),
      ).toBeVisible();
      await expect(page.getByText("5,5 га", { exact: true })).toBeVisible();
      await expect(page.getByRole("img", { name: "Граница поля" })).toHaveCount(
        0,
      );
    });
  } finally {
    try {
      for (const table of [
        "field_report_samples",
        "field_reports",
        "quality_decisions",
        "samples",
        "fields",
        "farms",
        "customers",
        "work_invites",
        "memberships",
      ]) {
        await pool.query(
          `DELETE FROM agroscan.${table} WHERE organization_id IN ($1,$2)`,
          [organization, foreign],
        );
      }
      await pool.query('DELETE FROM agroscan_auth."user" WHERE email=$1', [
        email,
      ]);
      await pool.query(
        "DELETE FROM agroscan.organizations WHERE id IN ($1,$2)",
        [organization, foreign],
      );
    } finally {
      await pool.end();
    }
  }
});
