import type { ZodType } from "zod";
import {
  canCreateFieldReports,
  canImportMeasurements,
  canReadApprovedResults,
  canReadFieldReports,
  canReadMeasurements,
  canReadQualityReviews,
  canWriteMeasurements,
  entityKinds,
  isApprovedSampleStatus,
  MeasurementImportError,
  WorkspaceError,
  type ApprovedSampleResult,
  type Customer,
  type EntityInput,
  type EntityKind,
  type EntityMap,
  type Farm,
  type Field,
  type FieldBoundary,
  type FieldReport,
  type FieldReportInput,
  type Measurement,
  type MeasurementImportJob,
  type MeasurementImportPreview,
  type MeasurementImportResult,
  type MeasurementImportRow,
  type MeasurementInput,
  type QualityReview,
  type QualityReviewInput,
  type RecordMetadata,
  type Sample,
  type Scope,
  type WorkspaceData,
} from "../domain";
import { applyReadScope, authorize, validateRelations } from "../domain/rules";
import { evaluateQualityReview } from "../domain/quality-review";
import { approvedResult, validateFieldReport } from "../domain/reports";
import {
  recommendationInput,
  sameRecommendationSources,
  type FieldRecommendations,
  type RecommendationInput,
} from "../domain/recommendations";
import {
  entitySchemas,
  fieldBoundarySchema,
  validateMeasurement,
} from "../domain/validation";
import { planMeasurementImport } from "./measurement-import";
import {
  competitionDemo,
  competitionFieldGeometry,
  competitionReadings,
} from "./competition-demo";
import { legacySeedWorkspace, seedWorkspace } from "./seed";

export interface WorkspaceRepository {
  open(): Promise<void>;
  list(scope: Scope): Promise<WorkspaceData>;
  prepareCompetitionDemo(scope: Scope): Promise<void>;
  updateFieldBoundary(
    scope: Scope,
    id: string,
    boundary: FieldBoundary,
    expectedBoundary?: FieldBoundary,
  ): Promise<Field>;
  create<K extends EntityKind>(
    scope: Scope,
    kind: K,
    input: EntityInput<K>,
  ): Promise<EntityMap[K]>;
  update<K extends EntityKind>(
    scope: Scope,
    kind: K,
    id: string,
    input: EntityInput<K>,
  ): Promise<EntityMap[K]>;
  remove(scope: Scope, kind: EntityKind, id: string): Promise<void>;
  listMeasurements(scope: Scope, sampleId: string): Promise<Measurement[]>;
  createMeasurement(
    scope: Scope,
    sampleId: string,
    input: MeasurementInput,
  ): Promise<Measurement>;
  updateMeasurement(
    scope: Scope,
    sampleId: string,
    id: string,
    input: MeasurementInput,
  ): Promise<Measurement>;
  removeMeasurement(scope: Scope, sampleId: string, id: string): Promise<void>;
  previewMeasurementImport(
    scope: Scope,
    rows: readonly MeasurementImportRow[],
  ): Promise<MeasurementImportPreview>;
  importMeasurements(
    scope: Scope,
    rows: readonly MeasurementImportRow[],
    fileName?: string,
  ): Promise<MeasurementImportResult>;
  listMeasurementImports(scope: Scope): Promise<MeasurementImportJob[]>;
  listQualityReviews(scope: Scope, sampleId: string): Promise<QualityReview[]>;
  recordQualityReview(
    scope: Scope,
    sampleId: string,
    input: QualityReviewInput,
  ): Promise<QualityReview>;
  listApprovedResults(
    scope: Scope,
    fieldId?: string,
  ): Promise<ApprovedSampleResult[]>;
  listFieldReports(scope: Scope, fieldId?: string): Promise<FieldReport[]>;
  getFieldReport(scope: Scope, reportId: string): Promise<FieldReport>;
  createFieldReport(
    scope: Scope,
    fieldId: string,
    input?: FieldReportInput,
  ): Promise<FieldReport>;
  getFieldRecommendations(
    scope: Scope,
    fieldId: string,
  ): Promise<FieldRecommendations | undefined>;
  saveFieldRecommendation(
    scope: Scope,
    fieldId: string,
    input: RecommendationInput,
    reviewIds?: string[],
  ): Promise<FieldRecommendations>;
  reset(scope?: Scope): Promise<void>;
}

const databaseName = "agroscankg-workspace";
const databaseVersion = 7;
const organizationIndex = "byOrganization";
const measurementStore = "measurements";
const qualityReviewStore = "qualityReviews";
const measurementImportStore = "measurementImports";
const fieldReportStore = "fieldReports";
const recommendationStore = "fieldRecommendations";
const specimenIndex = "byOrganizationAndSample";
const fieldReportIndex = "byOrganizationAndField";
const approvedSourceStores = [
  "farms",
  "fields",
  "samples",
  qualityReviewStore,
] as const;
const allStores = [
  ...entityKinds,
  measurementStore,
  qualityReviewStore,
  measurementImportStore,
  fieldReportStore,
  recommendationStore,
] as const;
const schemas: { [K in EntityKind]: ZodType<EntityInput<K>> } = entitySchemas;

function readRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionCompletion(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("Транзакция прервана."));
  });
}

async function runTransaction<T>(
  database: IDBDatabase,
  mode: IDBTransactionMode,
  task: (transaction: IDBTransaction) => Promise<T>,
  stores: readonly (typeof allStores)[number][] = entityKinds,
): Promise<T> {
  const transaction = database.transaction([...stores], mode);
  const completed = transactionCompletion(transaction);
  try {
    const result = await task(transaction);
    await completed;
    return result;
  } catch (error) {
    try {
      transaction.abort();
    } catch {
      // A failed request may already have aborted the transaction.
    }
    await completed.catch(() => undefined);
    throw error;
  }
}

function seedStores(transaction: IDBTransaction, organizationId?: string) {
  const seed = seedWorkspace();
  for (const kind of entityKinds) {
    const store = transaction.objectStore(kind);
    for (const record of seed[kind]) {
      if (!organizationId || record.organizationId === organizationId)
        store.add(record);
    }
  }
}

function updateDemoGeography(transaction: IDBTransaction) {
  const original = legacySeedWorkspace();
  const revised = seedWorkspace();
  const fields = transaction.objectStore("fields");
  const samples = transaction.objectStore("samples");
  const newFields = new Map(revised.fields.map((field) => [field.id, field]));
  const newSamples = new Map(
    revised.samples.map((sample) => [sample.id, sample]),
  );
  const groupedSamples = new Map<string, Sample[]>();
  for (const sample of original.samples) {
    const group = groupedSamples.get(sample.fieldId) ?? [];
    group.push(sample);
    groupedSamples.set(sample.fieldId, group);
  }

  for (const previous of original.fields) {
    const request = fields.get(previous.id) as IDBRequest<Field | undefined>;
    request.onsuccess = () => {
      const field = request.result;
      const replacement = newFields.get(previous.id);
      if (
        !field ||
        !replacement ||
        field.organizationId !== previous.organizationId ||
        field.createdAt !== previous.createdAt ||
        field.code !== previous.code
      )
        return;
      const legacyBoundary =
        field.farmId === previous.farmId &&
        field.latitude === previous.latitude &&
        field.longitude === previous.longitude &&
        JSON.stringify(field.boundary) === JSON.stringify(previous.boundary);
      if (legacyBoundary) {
        fields.put({
          ...field,
          latitude: replacement.latitude,
          longitude: replacement.longitude,
          boundary: replacement.boundary,
          areaHa:
            field.areaHa === previous.areaHa
              ? replacement.areaHa
              : field.areaHa,
          crop: field.crop === previous.crop ? replacement.crop : field.crop,
          notes:
            field.notes === previous.notes ? replacement.notes : field.notes,
        });
      }

      for (const oldSample of groupedSamples.get(field.id) ?? []) {
        const lookup = samples.get(oldSample.id) as IDBRequest<
          Sample | undefined
        >;
        lookup.onsuccess = () => {
          const sample = lookup.result;
          const newSample = newSamples.get(oldSample.id);
          if (
            !sample ||
            !newSample ||
            sample.organizationId !== oldSample.organizationId ||
            sample.createdAt !== oldSample.createdAt ||
            sample.code !== oldSample.code ||
            sample.type !== oldSample.type ||
            sample.fieldId !== oldSample.fieldId ||
            sample.latitude !== oldSample.latitude ||
            sample.longitude !== oldSample.longitude ||
            sample.gpsAccuracyM !== oldSample.gpsAccuracyM
          )
            return;
          samples.put({
            ...sample,
            latitude: legacyBoundary ? newSample.latitude : undefined,
            longitude: legacyBoundary ? newSample.longitude : undefined,
            gpsAccuracyM: undefined,
            crop:
              legacyBoundary &&
              field.crop === previous.crop &&
              sample.crop === oldSample.crop
                ? newSample.crop
                : sample.crop,
          });
        };
      }
    };
  }
}

function readCollection<K extends EntityKind>(
  transaction: IDBTransaction,
  kind: K,
  organizationId: string,
): Promise<EntityMap[K][]> {
  const index = transaction.objectStore(kind).index(organizationIndex);
  return readRequest<EntityMap[K][]>(index.getAll(organizationId));
}

async function readWorkspace(
  transaction: IDBTransaction,
  organizationId: string,
): Promise<WorkspaceData> {
  const [customers, farms, fields, orders, samples] = await Promise.all([
    readCollection(transaction, "customers", organizationId),
    readCollection(transaction, "farms", organizationId),
    readCollection(transaction, "fields", organizationId),
    readCollection(transaction, "orders", organizationId),
    readCollection(transaction, "samples", organizationId),
  ]);
  return { customers, farms, fields, orders, samples };
}

function validateInput<K extends EntityKind>(
  kind: K,
  input: EntityInput<K>,
): EntityInput<K> {
  const result = schemas[kind].safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new WorkspaceError(
      "invalid",
      issue?.message ?? "Проверьте введённые данные.",
    );
  }
  return result.data;
}

async function findMeasurement(
  store: IDBObjectStore,
  sample: Sample,
  id: string,
): Promise<Measurement> {
  const measurement = await readRequest<Measurement | undefined>(store.get(id));
  if (
    !measurement ||
    measurement.organizationId !== sample.organizationId ||
    measurement.sampleId !== sample.id
  ) {
    throw new WorkspaceError(
      "not-found",
      "Измерение для этого образца отсутствует.",
    );
  }
  return measurement;
}

function createSpecimenStore(database: IDBDatabase, name: string) {
  const store = database.createObjectStore(name, { keyPath: "id" });
  store.createIndex(organizationIndex, "organizationId");
  store.createIndex(specimenIndex, ["organizationId", "sampleId"]);
}

async function scopedSample(
  transaction: IDBTransaction,
  scope: Scope,
  sampleId: string,
): Promise<Sample> {
  const sample = await readRequest<Sample | undefined>(
    transaction.objectStore("samples").get(sampleId),
  );
  if (
    !sample ||
    sample.organizationId !== scope.organizationId ||
    (scope.role === "farmer" && sample.customerId !== scope.customerId)
  ) {
    throw new WorkspaceError(
      "not-found",
      "Образец отсутствует в доступной области.",
    );
  }
  return sample;
}

async function activeMeasurements(
  store: IDBObjectStore,
  sample: Sample,
): Promise<Measurement[]> {
  const measurements = await readRequest<Measurement[]>(
    store.index(specimenIndex).getAll([sample.organizationId, sample.id]),
  );
  return measurements
    .filter(({ archivedAt }) => !archivedAt)
    .sort(
      (first, second) =>
        second.measuredAt.localeCompare(first.measuredAt) ||
        second.createdAt.localeCompare(first.createdAt),
    );
}

async function sampleReviews(
  store: IDBObjectStore,
  sample: Sample,
): Promise<QualityReview[]> {
  const decisions = await readRequest<QualityReview[]>(
    store.index(specimenIndex).getAll([sample.organizationId, sample.id]),
  );
  return decisions.sort((first, second) => second.sequence - first.sequence);
}

async function readApprovedResults(
  transaction: IDBTransaction,
  scope: Scope,
  fieldId?: string,
): Promise<ApprovedSampleResult[]> {
  const [farms, fields, samples] = await Promise.all([
    readCollection(transaction, "farms", scope.organizationId),
    readCollection(transaction, "fields", scope.organizationId),
    readCollection(transaction, "samples", scope.organizationId),
  ]);
  const allowedFarms = new Set(
    farms
      .filter(
        (farm) =>
          !farm.archivedAt &&
          farm.status !== "archived" &&
          (scope.role !== "farmer" || farm.customerId === scope.customerId),
      )
      .map(({ id }) => id),
  );
  const allowedFields = new Set(
    fields
      .filter(
        (field) =>
          !field.archivedAt &&
          field.status !== "archived" &&
          allowedFarms.has(field.farmId),
      )
      .map(({ id }) => id),
  );
  const eligible = samples.filter(
    (sample) =>
      !sample.archivedAt &&
      isApprovedSampleStatus(sample.status) &&
      allowedFields.has(sample.fieldId) &&
      (fieldId === undefined || sample.fieldId === fieldId) &&
      (scope.role !== "farmer" || sample.customerId === scope.customerId),
  );
  const store = transaction.objectStore(qualityReviewStore);
  const snapshots = await Promise.all(
    eligible.map(async (sample) => {
      const [latest] = await sampleReviews(store, sample);
      return approvedResult(sample, latest);
    }),
  );
  return snapshots
    .filter(
      (snapshot): snapshot is ApprovedSampleResult => snapshot !== undefined,
    )
    .sort((first, second) =>
      second.review.createdAt.localeCompare(first.review.createdAt),
    );
}

async function readFieldReportContext(
  transaction: IDBTransaction,
  scope: Scope,
  fieldId: string,
) {
  const field = await readRequest<Field | undefined>(
    transaction.objectStore("fields").get(fieldId),
  );
  if (
    !field ||
    field.organizationId !== scope.organizationId ||
    field.archivedAt ||
    field.status === "archived"
  ) {
    throw new WorkspaceError(
      "not-found",
      "Активное поле отсутствует в этой организации.",
    );
  }
  const farm = await readRequest<Farm | undefined>(
    transaction.objectStore("farms").get(field.farmId),
  );
  if (
    !farm ||
    farm.organizationId !== scope.organizationId ||
    farm.archivedAt ||
    farm.status === "archived"
  ) {
    throw new WorkspaceError(
      "conflict",
      "Хозяйство выбранного поля недоступно.",
    );
  }
  const customer = await readRequest<Customer | undefined>(
    transaction.objectStore("customers").get(farm.customerId),
  );
  return {
    field,
    farm,
    customerName:
      customer?.organizationId === scope.organizationId
        ? customer.name
        : undefined,
  };
}

function authorizeFieldReportRead(scope: Scope) {
  authorize(scope);
  if (!canReadFieldReports(scope.role)) {
    throw new WorkspaceError("forbidden", "Отчёты недоступны текущей роли.");
  }
}

function fieldReportVisible(scope: Scope, report: FieldReport): boolean {
  return (
    report.organizationId === scope.organizationId &&
    (scope.role !== "farmer" || report.customerId === scope.customerId)
  );
}

function findRecord<K extends EntityKind>(
  data: WorkspaceData,
  kind: K,
  id: string,
): EntityMap[K] {
  const record = data[kind].find((item) => item.id === id);
  if (!record) {
    throw new WorkspaceError(
      "not-found",
      "Запись отсутствует в этой организации.",
    );
  }
  return record;
}

function appendSampleStatus(
  record: Sample,
  scope: Scope,
  at: string,
  previous?: Sample,
) {
  const history = previous?.statusHistory ?? [];
  record.statusHistory =
    previous?.status === record.status
      ? history
      : [...history, { status: record.status, at, role: scope.role }];
}

function mutateMetadata<K extends EntityKind>(
  kind: K,
  record: EntityMap[K],
  previous: EntityMap[K] | undefined,
  scope: Scope,
) {
  if (record.status === "archived") record.archivedAt = record.updatedAt;
  if (kind === "samples")
    appendSampleStatus(
      record as Sample,
      scope,
      record.updatedAt,
      previous as Sample | undefined,
    );
}

function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function authorizeMeasurementImport(scope: Scope) {
  authorize(scope, "samples", "update");
  if (!canImportMeasurements(scope.role)) {
    throw new WorkspaceError(
      "forbidden",
      "Импорт измерений недоступен текущей роли.",
    );
  }
}

function newMeasurement(
  scope: Scope,
  sample: Sample,
  input: MeasurementInput,
  timestamp: string,
  importJobId?: string,
): Measurement {
  return {
    ...input,
    id: newId(),
    organizationId: sample.organizationId,
    sampleId: sample.id,
    createdAt: timestamp,
    updatedAt: timestamp,
    revision: 1,
    operatorRole: scope.role,
    operatorId: scope.actorId,
    source: importJobId ? "import" : "manual",
    importJobId,
  };
}

async function analyzeImport(
  transaction: IDBTransaction,
  scope: Scope,
  rows: readonly MeasurementImportRow[],
) {
  const samples = await readCollection(
    transaction,
    "samples",
    scope.organizationId,
  );
  const store = transaction.objectStore(measurementStore);
  return planMeasurementImport(scope, rows, samples, (sample) =>
    activeMeasurements(store, sample),
  );
}

export class IndexedDbRepository implements WorkspaceRepository {
  private connection?: Promise<IDBDatabase>;

  constructor(private readonly name = databaseName) {}

  private openDatabase(): Promise<IDBDatabase> {
    if (this.connection) return this.connection;
    const connection = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB недоступна в этом браузере."));
        return;
      }

      const request = indexedDB.open(this.name, databaseVersion);
      let blocked = false;
      request.onblocked = () => {
        blocked = true;
        reject(
          new Error(
            "Закройте другие вкладки AgroScanKG, чтобы обновить базу данных.",
          ),
        );
      };
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = (event) => {
        const transaction = request.transaction;
        if (!transaction) return;
        if (event.oldVersion === 0) {
          for (const kind of entityKinds) {
            const store = request.result.createObjectStore(kind, {
              keyPath: "id",
            });
            store.createIndex(organizationIndex, "organizationId");
          }
          seedStores(transaction);
        }
        if (event.oldVersion < 2) {
          createSpecimenStore(request.result, measurementStore);
        }
        if (event.oldVersion < 3) {
          createSpecimenStore(request.result, qualityReviewStore);
        }
        if (event.oldVersion < 4) {
          request.result
            .createObjectStore(measurementImportStore, { keyPath: "id" })
            .createIndex(organizationIndex, "organizationId");
        }
        if (event.oldVersion < 5) {
          const store = request.result.createObjectStore(fieldReportStore, {
            keyPath: "id",
          });
          store.createIndex(organizationIndex, "organizationId");
          store.createIndex(fieldReportIndex, ["organizationId", "field.id"]);
        }
        if (event.oldVersion < 6) {
          request.result
            .createObjectStore(recommendationStore, {
              keyPath: ["organizationId", "fieldId"],
            })
            .createIndex(organizationIndex, "organizationId");
        }
        if (event.oldVersion > 0 && event.oldVersion < 7)
          updateDemoGeography(transaction);
      };
      request.onsuccess = () => {
        const database = request.result;
        if (blocked) {
          database.close();
          return;
        }
        const clearConnection = () => {
          if (this.connection === connection) this.connection = undefined;
        };
        database.onversionchange = () => {
          database.close();
          clearConnection();
        };
        database.onclose = clearConnection;
        resolve(database);
      };
    });
    this.connection = connection;
    void connection.catch(() => {
      if (this.connection === connection) this.connection = undefined;
    });
    return connection;
  }

  async open(): Promise<void> {
    await this.openDatabase();
  }

  async list(scope: Scope): Promise<WorkspaceData> {
    authorize(scope);
    const database = await this.openDatabase();
    const data = await runTransaction(database, "readonly", (transaction) =>
      readWorkspace(transaction, scope.organizationId),
    );
    return applyReadScope(data, scope);
  }

  async create<K extends EntityKind>(
    scope: Scope,
    kind: K,
    input: EntityInput<K>,
  ): Promise<EntityMap[K]> {
    authorize(scope, kind, "create");
    const values = validateInput(kind, input);
    const database = await this.openDatabase();
    return runTransaction(database, "readwrite", async (transaction) => {
      const data = await readWorkspace(transaction, scope.organizationId);
      const timestamp = new Date().toISOString();
      const metadata: RecordMetadata = {
        id: newId(),
        organizationId: scope.organizationId,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      const record = { ...values, ...metadata } as EntityMap[K];
      validateRelations(data, scope, kind, record);
      mutateMetadata(kind, record, undefined, scope);
      await readRequest(transaction.objectStore(kind).add(record));
      return record;
    });
  }

  async updateFieldBoundary(
    scope: Scope,
    id: string,
    boundary: FieldBoundary,
    expectedBoundary?: FieldBoundary,
  ): Promise<Field> {
    authorize(scope, "fields", "update");
    const value = fieldBoundarySchema.parse(boundary);
    const database = await this.openDatabase();
    return runTransaction(
      database,
      "readwrite",
      async (transaction) => {
        const store = transaction.objectStore("fields");
        const field = await readRequest<Field | undefined>(store.get(id));
        if (!field || field.organizationId !== scope.organizationId) {
          throw new WorkspaceError("not-found", "Поле не найдено.");
        }
        if (field.archivedAt || field.status === "archived") {
          throw new WorkspaceError(
            "conflict",
            "Границу архивного поля нельзя изменить.",
          );
        }
        if (
          JSON.stringify(field.boundary) !== JSON.stringify(expectedBoundary)
        ) {
          throw new WorkspaceError(
            "conflict",
            "Граница уже изменилась. Откройте редактор заново.",
          );
        }
        const updated = {
          ...field,
          boundary: value,
          updatedAt: new Date().toISOString(),
        };
        await readRequest(store.put(updated));
        return updated;
      },
      ["fields"],
    );
  }

  async update<K extends EntityKind>(
    scope: Scope,
    kind: K,
    id: string,
    input: EntityInput<K>,
  ): Promise<EntityMap[K]> {
    authorize(scope, kind, "update");
    const values = validateInput(kind, input);
    const database = await this.openDatabase();
    return runTransaction(
      database,
      "readwrite",
      async (transaction) => {
        const data = await readWorkspace(transaction, scope.organizationId);
        const previous = findRecord(data, kind, id);
        if (previous.archivedAt) {
          throw new WorkspaceError(
            "conflict",
            "Архивную запись нельзя изменить.",
          );
        }
        const record = {
          ...values,
          id: previous.id,
          organizationId: previous.organizationId,
          createdAt: previous.createdAt,
          updatedAt: new Date().toISOString(),
        } as EntityMap[K];
        validateRelations(data, scope, kind, record, previous);
        if (kind === "samples") {
          await this.validateSampleIdentity(
            transaction,
            previous as Sample,
            record as Sample,
          );
        }
        mutateMetadata(kind, record, previous, scope);
        await readRequest(transaction.objectStore(kind).put(record));
        return record;
      },
      kind === "samples" ? allStores : entityKinds,
    );
  }

  private async validateSampleIdentity(
    transaction: IDBTransaction,
    previous: Sample,
    record: Sample,
  ) {
    const provenanceChanged =
      previous.latitude !== record.latitude ||
      previous.longitude !== record.longitude ||
      previous.gpsAccuracyM !== record.gpsAccuracyM ||
      previous.depthCm !== record.depthCm ||
      (previous.method?.trim() ?? "") !== (record.method?.trim() ?? "");
    if (provenanceChanged && isApprovedSampleStatus(previous.status)) {
      throw new WorkspaceError(
        "conflict",
        "Чтобы исправить данные отбора утверждённой пробы, откройте пересмотр в контроле качества.",
      );
    }
    const identityChanged =
      previous.type !== record.type ||
      previous.sampledAt !== record.sampledAt ||
      previous.fieldId !== record.fieldId ||
      previous.farmId !== record.farmId ||
      previous.customerId !== record.customerId;
    if (identityChanged) {
      const index = transaction
        .objectStore(measurementStore)
        .index(specimenIndex);
      if (
        await readRequest(index.count([previous.organizationId, previous.id]))
      ) {
        throw new WorkspaceError(
          "conflict",
          "Материал, время отбора и принадлежность образца с измерениями уже зафиксированы.",
        );
      }
    }
  }

  async remove(scope: Scope, kind: EntityKind, id: string): Promise<void> {
    authorize(scope, kind, "remove");
    const database = await this.openDatabase();
    return runTransaction(database, "readwrite", async (transaction) => {
      const data = await readWorkspace(transaction, scope.organizationId);
      const previous = findRecord(data, kind, id);
      if (previous.archivedAt) return;
      const at = new Date().toISOString();
      const status =
        kind === "orders"
          ? previous.status === "delivered"
            ? "delivered"
            : "cancelled"
          : "archived";
      const record = { ...previous, status, archivedAt: at, updatedAt: at };
      if (kind === "samples")
        appendSampleStatus(record as Sample, scope, at, previous as Sample);
      await readRequest(transaction.objectStore(kind).put(record));
    });
  }

  private async withSampleMeasurements<T>(
    scope: Scope,
    sampleId: string,
    mode: IDBTransactionMode,
    operation: (store: IDBObjectStore, sample: Sample) => Promise<T>,
  ): Promise<T> {
    const writing = mode === "readwrite";
    authorize(scope, "samples", writing ? "update" : "read");
    const database = await this.openDatabase();
    return runTransaction(
      database,
      mode,
      async (transaction) => {
        const sample = await scopedSample(transaction, scope, sampleId);
        if (!canReadMeasurements(scope.role, sample.status)) {
          throw new WorkspaceError(
            "forbidden",
            "Измерения недоступны текущей роли.",
          );
        }
        if (
          writing &&
          (sample.archivedAt ||
            !canWriteMeasurements(scope.role, sample.status))
        ) {
          throw new WorkspaceError(
            "forbidden",
            "Изменение измерений недоступно для текущей роли или статуса образца.",
          );
        }
        return operation(transaction.objectStore(measurementStore), sample);
      },
      ["samples", measurementStore],
    );
  }

  async listMeasurements(
    scope: Scope,
    sampleId: string,
  ): Promise<Measurement[]> {
    return this.withSampleMeasurements(
      scope,
      sampleId,
      "readonly",
      activeMeasurements,
    );
  }

  async createMeasurement(
    scope: Scope,
    sampleId: string,
    input: MeasurementInput,
  ): Promise<Measurement> {
    return this.withSampleMeasurements(
      scope,
      sampleId,
      "readwrite",
      async (store, sample) => {
        const measurement = newMeasurement(
          scope,
          sample,
          validateMeasurement(input, sample),
          new Date().toISOString(),
        );
        await readRequest(store.add(measurement));
        return measurement;
      },
    );
  }

  async updateMeasurement(
    scope: Scope,
    sampleId: string,
    id: string,
    input: MeasurementInput,
  ): Promise<Measurement> {
    return this.withSampleMeasurements(
      scope,
      sampleId,
      "readwrite",
      async (store, sample) => {
        const previous = await findMeasurement(store, sample, id);
        if (previous.archivedAt) {
          throw new WorkspaceError(
            "conflict",
            "Архивное измерение нельзя изменить.",
          );
        }
        const measurement = {
          ...previous,
          ...validateMeasurement(input, sample),
          updatedAt: new Date().toISOString(),
          revision: (previous.revision ?? 0) + 1,
          lastEditorRole: scope.role,
          lastEditorId: scope.actorId,
        };
        await readRequest(store.put(measurement));
        return measurement;
      },
    );
  }

  async removeMeasurement(
    scope: Scope,
    sampleId: string,
    id: string,
  ): Promise<void> {
    return this.withSampleMeasurements(
      scope,
      sampleId,
      "readwrite",
      async (store, sample) => {
        const measurement = await findMeasurement(store, sample, id);
        if (measurement.archivedAt) return;
        const timestamp = new Date().toISOString();
        await readRequest(
          store.put({
            ...measurement,
            archivedAt: timestamp,
            updatedAt: timestamp,
          }),
        );
      },
    );
  }

  async previewMeasurementImport(
    scope: Scope,
    rows: readonly MeasurementImportRow[],
  ): Promise<MeasurementImportPreview> {
    authorizeMeasurementImport(scope);
    const database = await this.openDatabase();
    return runTransaction(
      database,
      "readonly",
      async (transaction) => {
        const plan = await analyzeImport(transaction, scope, rows);
        return { valid: plan.accepted.length, issues: plan.issues };
      },
      ["samples", measurementStore],
    );
  }

  async importMeasurements(
    scope: Scope,
    rows: readonly MeasurementImportRow[],
    fileName?: string,
  ): Promise<MeasurementImportResult> {
    authorizeMeasurementImport(scope);
    if (rows.length === 0) {
      throw new WorkspaceError(
        "invalid",
        "В импортируемом наборе отсутствуют измерения.",
      );
    }
    const database = await this.openDatabase();
    return runTransaction(
      database,
      "readwrite",
      async (transaction) => {
        const plan = await analyzeImport(transaction, scope, rows);
        if (plan.issues.length > 0)
          throw new MeasurementImportError(plan.issues[0]);

        const timestamp = new Date().toISOString();
        const job: MeasurementImportJob = {
          id: newId(),
          organizationId: scope.organizationId,
          createdAt: timestamp,
          updatedAt: timestamp,
          fileName:
            fileName?.split(/[\\/]/).at(-1)?.trim().slice(0, 255) || undefined,
          inserted: plan.accepted.length,
          operatorRole: scope.role,
          operatorId: scope.actorId,
        };
        const measurements = plan.accepted.map(({ sample, input }) =>
          newMeasurement(scope, sample, input, timestamp, job.id),
        );
        const store = transaction.objectStore(measurementStore);
        const jobs = transaction.objectStore(measurementImportStore);
        await Promise.all([
          readRequest(jobs.add(job)),
          ...measurements.map((measurement) =>
            readRequest(store.add(measurement)),
          ),
        ]);
        return { inserted: measurements.length, measurements, job };
      },
      ["samples", measurementStore, measurementImportStore],
    );
  }

  async listMeasurementImports(scope: Scope): Promise<MeasurementImportJob[]> {
    authorizeMeasurementImport(scope);
    const database = await this.openDatabase();
    return runTransaction(
      database,
      "readonly",
      async (transaction) => {
        const index = transaction
          .objectStore(measurementImportStore)
          .index(organizationIndex);
        const jobs = await readRequest<MeasurementImportJob[]>(
          index.getAll(scope.organizationId),
        );
        return jobs.sort((first, second) =>
          second.createdAt.localeCompare(first.createdAt),
        );
      },
      [measurementImportStore],
    );
  }

  async listQualityReviews(
    scope: Scope,
    sampleId: string,
  ): Promise<QualityReview[]> {
    authorize(scope, "samples", "read");
    if (!canReadQualityReviews(scope.role)) {
      throw new WorkspaceError(
        "forbidden",
        "История контроля качества недоступна текущей роли.",
      );
    }
    const database = await this.openDatabase();
    return runTransaction(
      database,
      "readonly",
      async (transaction) => {
        const sample = await scopedSample(transaction, scope, sampleId);
        return sampleReviews(
          transaction.objectStore(qualityReviewStore),
          sample,
        );
      },
      ["samples", qualityReviewStore],
    );
  }

  async recordQualityReview(
    scope: Scope,
    sampleId: string,
    input: QualityReviewInput,
  ): Promise<QualityReview> {
    authorize(scope, "samples", "read");
    if (!canReadQualityReviews(scope.role)) {
      throw new WorkspaceError(
        "forbidden",
        "Контроль качества недоступен текущей роли.",
      );
    }
    const database = await this.openDatabase();
    return runTransaction(
      database,
      "readwrite",
      async (transaction) => {
        const sample = await scopedSample(transaction, scope, sampleId);
        const reviewStore = transaction.objectStore(qualityReviewStore);
        const [measurements, reviews] = await Promise.all([
          activeMeasurements(transaction.objectStore(measurementStore), sample),
          sampleReviews(reviewStore, sample),
        ]);
        const [latest] = reviews;
        const decision = evaluateQualityReview(
          scope,
          sample,
          input,
          measurements,
          latest,
        );
        const timestamp = new Date().toISOString();
        const review: QualityReview = {
          ...decision.input,
          id: newId(),
          organizationId: sample.organizationId,
          sampleId,
          createdAt: timestamp,
          updatedAt: timestamp,
          sequence: (latest?.sequence ?? 0) + 1,
          reviewerRole: scope.role,
          reviewerId: scope.actorId,
          measurements,
        };
        if (decision.status !== sample.status) {
          const updated = {
            ...sample,
            status: decision.status,
            updatedAt: timestamp,
          };
          appendSampleStatus(updated, scope, timestamp, sample);
          await readRequest(transaction.objectStore("samples").put(updated));
        }
        await readRequest(reviewStore.add(review));
        return review;
      },
      ["samples", measurementStore, qualityReviewStore],
    );
  }

  async listApprovedResults(
    scope: Scope,
    fieldId?: string,
  ): Promise<ApprovedSampleResult[]> {
    authorize(scope, "samples", "read");
    if (!canReadApprovedResults(scope.role)) {
      throw new WorkspaceError(
        "forbidden",
        "Утверждённые результаты недоступны текущей роли.",
      );
    }
    const database = await this.openDatabase();
    return runTransaction(
      database,
      "readonly",
      (transaction) => readApprovedResults(transaction, scope, fieldId),
      approvedSourceStores,
    );
  }

  async listFieldReports(
    scope: Scope,
    fieldId?: string,
  ): Promise<FieldReport[]> {
    authorizeFieldReportRead(scope);
    const database = await this.openDatabase();
    return runTransaction(
      database,
      "readonly",
      async (transaction) => {
        const store = transaction.objectStore(fieldReportStore);
        const request =
          fieldId === undefined
            ? store.index(organizationIndex).getAll(scope.organizationId)
            : store
                .index(fieldReportIndex)
                .getAll([scope.organizationId, fieldId]);
        const reports = await readRequest<FieldReport[]>(request);
        return reports
          .filter((report) => fieldReportVisible(scope, report))
          .sort(
            (first, second) =>
              second.createdAt.localeCompare(first.createdAt) ||
              second.version - first.version,
          );
      },
      [fieldReportStore],
    );
  }

  async getFieldReport(scope: Scope, reportId: string): Promise<FieldReport> {
    authorizeFieldReportRead(scope);
    const database = await this.openDatabase();
    return runTransaction(
      database,
      "readonly",
      async (transaction) => {
        const report = await readRequest<FieldReport | undefined>(
          transaction.objectStore(fieldReportStore).get(reportId),
        );
        if (!report || !fieldReportVisible(scope, report)) {
          throw new WorkspaceError(
            "not-found",
            "Отчёт отсутствует в доступной области.",
          );
        }
        return report;
      },
      [fieldReportStore],
    );
  }

  async prepareCompetitionDemo(scope: Scope): Promise<void> {
    authorize(scope, "samples", "create");
    const fixture = competitionDemo;
    if (
      scope.organizationId !== fixture.organizationId ||
      !canCreateFieldReports(scope.role)
    ) {
      throw new WorkspaceError(
        "forbidden",
        "Набор DEMO доступен администратору Чуйской области.",
      );
    }
    const database = await this.openDatabase();
    await runTransaction(
      database,
      "readwrite",
      async (transaction) => {
        const store = transaction.objectStore("samples");
        const { field, farm } = await readFieldReportContext(
          transaction,
          scope,
          fixture.fieldId,
        );
        if (
          farm.customerId !== fixture.customerId ||
          JSON.stringify(field.boundary) !==
            JSON.stringify(competitionFieldGeometry.geometry)
        ) {
          throw new WorkspaceError(
            "conflict",
            "Для показа нужен сохранённый демонстрационный контур поля FLD-1-001.",
          );
        }
        const existing = await readRequest<Sample | undefined>(
          store.get(fixture.sampleId),
        );
        if (existing) {
          if (
            existing.organizationId === fixture.organizationId &&
            existing.fieldId === field.id &&
            !existing.archivedAt &&
            isApprovedSampleStatus(existing.status)
          )
            return;
          throw new WorkspaceError(
            "conflict",
            "Демонстрационная проба уже существует в изменённом состоянии.",
          );
        }
        const at = new Date().toISOString();
        const [longitude, latitude] =
          competitionFieldGeometry.properties.samplingPoints.at(-1)!;
        const operator: Scope = {
          organizationId: fixture.organizationId,
          role: "laboratory-specialist",
          actorId: "demo-competition-lab",
        };
        const reviewer: Scope = {
          organizationId: fixture.organizationId,
          role: "agronomist",
          actorId: "demo-competition-review",
        };
        const ready: Sample = {
          id: fixture.sampleId,
          code: fixture.code,
          organizationId: fixture.organizationId,
          farmId: farm.id,
          fieldId: field.id,
          customerId: fixture.customerId,
          createdAt: at,
          updatedAt: at,
          sampledAt: at,
          receivedAt: at,
          type: "soil",
          status: "quality-review",
          longitude,
          latitude,
          crop: field.crop,
          depthCm: 20,
          method: "Учебная точка DEMO",
          notes:
            "Координаты внутри поля FTW. Отбор и лабораторные результаты синтетические.",
          statusHistory: [
            { status: "quality-review", at, role: operator.role },
          ],
        };
        const readings = competitionReadings(at).map((input) =>
          newMeasurement(
            operator,
            ready,
            validateMeasurement(input, ready),
            at,
          ),
        );
        const checked = evaluateQualityReview(
          operator,
          ready,
          { decision: "checked", reviewer: "Лаборатория DEMO" },
          readings,
          undefined,
        );
        const reviewContext = {
          organizationId: fixture.organizationId,
          sampleId: ready.id,
          createdAt: at,
          updatedAt: at,
          measurements: readings,
        };
        const fingerprint: QualityReview = {
          ...reviewContext,
          ...checked.input,
          id: newId(),
          sequence: 1,
          reviewerRole: operator.role,
          reviewerId: operator.actorId,
        };
        const approval = evaluateQualityReview(
          reviewer,
          ready,
          { decision: "approved", reviewer: "Контроль качества DEMO" },
          readings,
          fingerprint,
        );
        const sample = { ...ready, status: approval.status };
        appendSampleStatus(sample, reviewer, at, ready);
        const reviews = transaction.objectStore(qualityReviewStore);
        const measurements = transaction.objectStore(measurementStore);
        await Promise.all([
          readRequest(store.add(sample)),
          ...readings.map((reading) => readRequest(measurements.add(reading))),
          readRequest(reviews.add(fingerprint)),
          readRequest(
            reviews.add({
              ...reviewContext,
              ...approval.input,
              id: newId(),
              sequence: 2,
              reviewerRole: reviewer.role,
              reviewerId: reviewer.actorId,
            } satisfies QualityReview),
          ),
        ]);
      },
      [
        "farms",
        "fields",
        "customers",
        "samples",
        measurementStore,
        qualityReviewStore,
      ],
    );
  }

  async createFieldReport(
    scope: Scope,
    fieldId: string,
    input: FieldReportInput = {},
  ): Promise<FieldReport> {
    authorize(scope, "fields", "read");
    if (!canCreateFieldReports(scope.role)) {
      throw new WorkspaceError(
        "forbidden",
        "Формирование отчётов недоступно текущей роли.",
      );
    }
    const details = validateFieldReport(input);
    const database = await this.openDatabase();
    return runTransaction(
      database,
      "readwrite",
      async (transaction) => {
        const [{ field, farm, customerName }, samples] = await Promise.all([
          readFieldReportContext(transaction, scope, fieldId),
          readApprovedResults(transaction, scope, fieldId),
        ]);
        if (samples.length === 0) {
          throw new WorkspaceError(
            "invalid",
            "Для отчёта требуется хотя бы один образец с утверждёнными измерениями.",
          );
        }
        const store = transaction.objectStore(fieldReportStore);
        const previous = await readRequest<FieldReport[]>(
          store.index(fieldReportIndex).getAll([scope.organizationId, fieldId]),
        );
        const version =
          previous.reduce((max, report) => Math.max(max, report.version), 0) +
          1;
        const timestamp = new Date().toISOString();
        const record = await readRequest<FieldRecommendations | undefined>(
          transaction
            .objectStore(recommendationStore)
            .get([scope.organizationId, fieldId]),
        );
        const recommendation = record?.approved;
        const report: FieldReport = {
          id: newId(),
          organizationId: scope.organizationId,
          createdAt: timestamp,
          updatedAt: timestamp,
          number: `AS-${field.code}-${String(version).padStart(3, "0")}`,
          version,
          title: details.title || field.name,
          notes: details.notes || undefined,
          limitations: details.limitations || undefined,
          demo: true,
          field,
          farm,
          customerId: farm.customerId,
          customerName,
          createdByRole: scope.role,
          createdById: scope.actorId,
          samples,
          recommendation:
            recommendation &&
            sameRecommendationSources(
              recommendation.reviewIds,
              samples.map(({ review }) => review.id),
            )
              ? recommendation
              : undefined,
        };
        await readRequest(store.add(report));
        const sampleStore = transaction.objectStore("samples");
        for (const { sample } of samples) {
          if (sample.status !== "approved") continue;
          const reported: Sample = {
            ...sample,
            status: "report-generated",
            updatedAt: timestamp,
          };
          appendSampleStatus(reported, scope, timestamp, sample);
          await readRequest(sampleStore.put(reported));
        }
        return report;
      },
      [
        ...approvedSourceStores,
        "customers",
        fieldReportStore,
        recommendationStore,
      ],
    );
  }

  async getFieldRecommendations(scope: Scope, fieldId: string) {
    authorizeFieldReportRead(scope);
    const database = await this.openDatabase();
    return runTransaction(
      database,
      "readonly",
      async (transaction) => {
        const { farm } = await readFieldReportContext(
          transaction,
          scope,
          fieldId,
        );
        if (scope.role === "farmer" && farm.customerId !== scope.customerId)
          return;
        const record = await readRequest<FieldRecommendations | undefined>(
          transaction
            .objectStore(recommendationStore)
            .get([scope.organizationId, fieldId]),
        );
        if (record && !canCreateFieldReports(scope.role))
          return { ...record, draft: undefined };
        return record;
      },
      ["fields", "farms", "customers", recommendationStore],
    );
  }

  async saveFieldRecommendation(
    scope: Scope,
    fieldId: string,
    input: RecommendationInput,
    reviewIds?: string[],
  ) {
    authorize(scope, "fields", "read");
    if (!canCreateFieldReports(scope.role)) {
      throw new WorkspaceError(
        "forbidden",
        "У текущей роли нет прав на рекомендации.",
      );
    }
    const parsed = recommendationInput.safeParse(input);
    if (
      !parsed.success ||
      (reviewIds && (!parsed.data.conclusion || !parsed.data.actions))
    ) {
      throw new WorkspaceError(
        "invalid",
        "Заполните заключение и рекомендации перед утверждением.",
      );
    }
    const details = parsed.data;
    const database = await this.openDatabase();
    return runTransaction(
      database,
      "readwrite",
      async (transaction) => {
        await readFieldReportContext(transaction, scope, fieldId);
        const store = transaction.objectStore(recommendationStore);
        const prior = await readRequest<FieldRecommendations | undefined>(
          store.get([scope.organizationId, fieldId]),
        );
        const record: FieldRecommendations = {
          organizationId: scope.organizationId,
          fieldId,
          approved: prior?.approved,
          draft: details,
        };
        if (reviewIds) {
          const sources = (
            await readApprovedResults(transaction, scope, fieldId)
          ).map(({ review }) => review.id);
          if (
            !sources.length ||
            !sameRecommendationSources(sources, reviewIds)
          ) {
            throw new WorkspaceError(
              "conflict",
              "Утверждённые анализы изменились. Обновите данные поля и проверьте их перед утверждением.",
            );
          }
          record.approved = {
            ...details,
            approvedAt: new Date().toISOString(),
            approvedByRole: scope.role,
            approvedById: scope.actorId,
            reviewIds: sources,
          };
          record.draft = undefined;
        }
        await readRequest(store.put(record));
        return record;
      },
      [...approvedSourceStores, "customers", recommendationStore],
    );
  }

  async reset(scope?: Scope): Promise<void> {
    if (scope) {
      authorize(scope);
      if (!["super-admin", "organization-admin"].includes(scope.role)) {
        throw new WorkspaceError("forbidden", "Сброс доступен администратору.");
      }
    }
    const database = await this.openDatabase();
    await runTransaction(
      database,
      "readwrite",
      async (transaction) => {
        if (scope?.role === "organization-admin") {
          await Promise.all(
            allStores.map(async (kind) => {
              const store = transaction.objectStore(kind);
              const keys = await readRequest(
                store.index(organizationIndex).getAllKeys(scope.organizationId),
              );
              await Promise.all(
                keys.map((id) => readRequest(store.delete(id))),
              );
            }),
          );
          seedStores(transaction, scope.organizationId);
          return;
        }
        await Promise.all(
          allStores.map((kind) =>
            readRequest(transaction.objectStore(kind).clear()),
          ),
        );
        seedStores(transaction);
      },
      allStores,
    );
  }
}

export const repository: WorkspaceRepository = new IndexedDbRepository();
