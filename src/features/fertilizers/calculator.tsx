"use client";

import { Calculator, Plus, X } from "lucide-react";
import { useState } from "react";
import { choose, type Language } from "@/locales/messages";
import { useWorkspace } from "@/providers/workspace";
import { budgetDifference, calculateFertilizerCosts, type FertilizerScenario } from "./costs";
import styles from "./calculator.module.css";

type Inputs = Record<keyof FertilizerScenario, string>;
type Draft = { id: number; name: string; fieldId: string; inputs: Inputs };

const inputFields = [
  ["areaHa", "Площадь, га", "Аянт, га", "Area, ha"],
  [
    "rateKgHa",
    "Заданная норма, кг/га",
    "Белгиленген норма, кг/га",
    "Entered rate, kg/ha",
  ],
  ["pricePerKg", "Цена, сом/кг", "Баасы, сом/кг", "Price, KGS/kg"],
  [
    "applicationPerHa",
    "Внесение, сом/га",
    "Чачуу, сом/га",
    "Application, KGS/ha",
  ],
  ["nitrogen", "N, %", "N, %", "N, %"],
  ["phosphate", "P₂O₅, %", "P₂O₅, %", "P₂O₅, %"],
  ["potash", "K₂O, %", "K₂O, %", "K₂O, %"],
] as const satisfies readonly (readonly [
  keyof FertilizerScenario,
  string,
  string,
  string,
])[];

const newDraft = (id: number): Draft => ({
  id,
  name: "",
  fieldId: "",
  inputs: {
    areaHa: "",
    rateKgHa: "",
    pricePerKg: "",
    applicationPerHa: "",
    nitrogen: "",
    phosphate: "",
    potash: "",
  },
});

function evaluate(inputs: Inputs) {
  if (
    ![inputs.areaHa, inputs.rateKgHa, inputs.pricePerKg].every((value) =>
      value.trim(),
    )
  )
    return null;
  if (
    Object.values(inputs).some(
      (value) => value && !/^\s*\d+(?:[.,]\d+)?\s*$/.test(value),
    )
  )
    return null;
  const [
    areaHa,
    rateKgHa,
    pricePerKg,
    applicationPerHa,
    nitrogen,
    phosphate,
    potash,
  ] = inputFields.map(([key]) => Number(inputs[key].replace(",", ".")));
  return calculateFertilizerCosts({
    areaHa,
    rateKgHa,
    pricePerKg,
    applicationPerHa,
    nitrogen,
    phosphate,
    potash,
  });
}

function Result({ draft, language }: { draft: Draft; language: Language }) {
  const local = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  const output = evaluate(draft.inputs);
  if (!output) {
    const ready =
      draft.inputs.areaHa && draft.inputs.rateKgHa && draft.inputs.pricePerKg;
    return (
      <p className={styles.hint}>
        {ready
          ? local(
              "Проверьте числа. Площадь должна быть больше нуля, сумма долей — до 100%.",
              "Сандарды текшериңиз. Аянт нөлдөн чоң, үлүштөрдүн суммасы 100% чейин болушу керек.",
              "Check the figures. Area must be positive and nutrient shares must total at most 100%.",
            )
          : local(
              "Введите площадь, норму и цену",
              "Аянтты, норманы жана бааны киргизиңиз",
              "Enter the area, rate, and price",
            )}
      </p>
    );
  }
  const locale = { ru: "ru-KG", ky: "ky-KG", en: "en-GB" }[language];
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const kg = local("кг", "кг", "kg");
  const currency = local("сом", "сом", "KGS");
  const rows = [
    [local("Общая масса", "Жалпы салмак", "Total mass"), output.massKg, kg],
    [
      local("Стоимость удобрения", "Жер семирткичтин баасы", "Product cost"),
      output.productCost,
      currency,
    ],
    [
      local("Стоимость внесения", "Чачуу баасы", "Application cost"),
      output.applicationCost,
      currency,
    ],
    [
      local("Бюджет на гектар", "Гектарга бюджет", "Cost per hectare"),
      output.costPerHa,
      currency,
    ],
  ] as const;
  return (
    <div className={styles.output} aria-live="polite">
      <div className={styles.total}>
        <span>{local("Общий бюджет", "Жалпы бюджет", "Total budget")}</span>
        <strong>
          {format.format(output.totalCost)} {currency}
        </strong>
      </div>
      <dl>
        {rows.map(([label, value, unit]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {format.format(value)} {unit}
            </dd>
          </div>
        ))}
      </dl>
      <div className={styles.nutrients}>
        {[["N",output.nitrogenKg],["P₂O₅",output.phosphateKg],["K₂O",output.potashKg]].map(([key,mass])=><meter key={key} min={0} max={output.massKg||1} value={Number(mass)} aria-label={String(key)}/>)}
        <span>
          N{" "}
          <strong>
            {format.format(output.nitrogenKg)} {kg}
          </strong>
        </span>
        <span>
          P₂O₅{" "}
          <strong>
            {format.format(output.phosphateKg)} {kg}
          </strong>
        </span>
        <span>
          K₂O{" "}
          <strong>
            {format.format(output.potashKg)} {kg}
          </strong>
        </span>
      </div>
    </div>
  );
}

export function FertilizerCalculator() {
  const { language, data, scope } = useWorkspace();
  return (
    <WorkspaceCalculator
      key={scope.organizationId + scope.role}
      language={language}
      fields={data.fields}
    />
  );
}

function WorkspaceCalculator({
  language,
  fields,
}: {
  language: Language;
  fields: readonly {
    id: string;
    name: string;
    areaHa: number;
    archivedAt?: string;
  }[];
}) {
  const local = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  const [drafts, setDrafts] = useState<Draft[]>([newDraft(1)]);
  const baseline = drafts[0];
  const initial = evaluate(baseline.inputs);
  const money = new Intl.NumberFormat(language, {maximumFractionDigits: 2});
  const [nextId, setNextId] = useState(2);
  const edit = (id: number, update: (draft: Draft) => Draft) =>
    setDrafts((all) =>
      all.map((draft) => (draft.id === id ? update(draft) : draft)),
    );

  return (
    <div className={styles.layout}>
      <div className="dashboard-heading">
        <div>
          <h1>{local("Удобрения", "Жер семирткичтер", "Fertilizers")}</h1>
          <p>
            {local(
              "Сравнение массы, стоимости и состава по заданной норме внесения.",
              "Белгиленген норма боюнча салмакты, бааны жана курамды салыштыруу.",
              "Compare mass, cost, and composition using an entered application rate.",
            )}
          </p>
        </div>
        <button
          className="button button-primary"
          onClick={() => {
            setDrafts((all) => [...all, newDraft(nextId)]);
            setNextId((id) => id + 1);
          }}
          disabled={drafts.length >= 4}
        >
          <Plus size={16} aria-hidden />
          {local("Добавить сценарий", "Сценарий кошуу", "Add scenario")}
        </button>
      </div>
      <div className={styles.cards}>
        {drafts.map((draft) => (
          <section
            className={"panel " + styles.card}
            key={draft.id}
            aria-labelledby={"fertilizer-scenario-" + draft.id}
          >
            <header>
              <span className="metric-icon">
                <Calculator size={17} aria-hidden />
              </span>
              <h2 id={"fertilizer-scenario-" + draft.id}>
                {local("Сценарий", "Сценарий", "Scenario")} {draft.id}
              </h2>
              {drafts.length > 1 && (
                <button
                  className="icon-button"
                  aria-label={
                    local(
                      "Удалить сценарий",
                      "Сценарийди алып салуу",
                      "Remove scenario",
                    ) +
                    " " +
                    draft.id
                  }
                  onClick={() =>
                    setDrafts((all) => all.filter(({ id }) => id !== draft.id))
                  }
                >
                  <X size={17} aria-hidden />
                </button>
              )}
            </header>
            <div className={styles.form}>
              <label>
                {local(
                  "Название удобрения",
                  "Жер семирткичтин аталышы",
                  "Fertilizer name",
                )}
                <input
                  value={draft.name}
                  maxLength={100}
                  onChange={(event) =>
                    edit(draft.id, (entry) => ({
                      ...entry,
                      name: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                {local("Поле", "Талаа", "Field")}
                <select
                  value={draft.fieldId}
                  onChange={(event) => {
                    const fieldId = event.target.value;
                    const field = fields.find(({ id }) => id === fieldId);
                    edit(draft.id, (entry) => ({
                      ...entry,
                      fieldId,
                      inputs: {
                        ...entry.inputs,
                        areaHa: field ? String(field.areaHa) : "",
                      },
                    }));
                  }}
                >
                  <option value="">
                    {local(
                      "Указать площадь вручную",
                      "Аянтты кол менен киргизүү",
                      "Enter area manually",
                    )}
                  </option>
                  {fields
                    .filter(({ archivedAt }) => !archivedAt)
                    .map(({ id, name }) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                </select>
              </label>
              {inputFields.map(([key, ru, ky, en]) => (
                <label key={key}>
                  {local(ru, ky, en)}
                  <input
                    inputMode="decimal"
                    maxLength={16}
                    value={draft.inputs[key]}
                    onChange={(event) => {
                      const value = event.target.value;
                      edit(draft.id, (entry) => ({
                        ...entry,
                        inputs: { ...entry.inputs, [key]: value },
                      }));
                    }}
                  />
                </label>
              ))}
            </div>
            <Result draft={draft} language={language} />
            {evaluate(draft.inputs) && (
              <p className={styles.plan}>
                {draft.name || fields.find(f => f.id === draft.fieldId)?.name}
                {" "}{draft.inputs.areaHa} {local("га","га","ha")} · {draft.inputs.rateKgHa} {local("кг/га","кг/га","kg/ha")}
              </p>
            )}
          </section>
        ))}
      </div>
      {initial && drafts.length > 1 && (
        <section className={"panel flow-grid " + styles.summary} aria-live="polite">
          <h2>{local("Сравнение бюджета","Бюджетти салыштыруу","Budget comparison")}</h2>
          <p>{local("Базовый сценарий","Негизги сценарий","Baseline")} {baseline.id} · {money.format(initial.costPerHa)} KGS/{local("га","га","ha")}</p>
          {drafts.slice(1).map(draft => {
            const result = evaluate(draft.inputs);
            if (!result) return <p key={draft.id}>{local("Заполните сценарий","Сценарийди толтуруңуз","Complete scenario")} {draft.id}</p>;
            const same = draft.fieldId === baseline.fieldId &&
              Number(draft.inputs.areaHa.replace(",", ".")) === Number(baseline.inputs.areaHa.replace(",", "."));
            const delta = budgetDifference(same ? initial.totalCost : initial.costPerHa, same ? result.totalCost : result.costPerHa);
            return <div key={draft.id}>
              <b>{local("Сценарий","Сценарий","Scenario")} {draft.id} {draft.name}</b>
              <strong data-saving={delta > 0}>
                {delta > 0 ? local("Экономия","Үнөм","Savings") : delta < 0 ? local("Доплата","Кошумча чыгым","Extra cost") : local("Без разницы","Айырма жок","Same cost")}
                {" "}{money.format(Math.abs(delta))} KGS{same ? "" : local("/га","/га","/ha")}
              </strong>
            </div>
          })}
          <small>{local("Сравниваем затраты, без прогноза урожайности. Для разных полей или площадей показана разница на гектар.","Чыгымдар түшүмдү болжолдобой салыштырылат. Ар башка талаалар үчүн айырма гектарына берилет.","Costs only, without yield forecasts. Different fields or areas are compared per hectare.")}</small>
        </section>
      )}
      {drafts.some(d => evaluate(d.inputs)) && <button className="button button-secondary" onClick={()=>window.print()}>{local("Печать плана","Планды басып чыгаруу","Print plan")}</button>}
    </div>
  );
}
